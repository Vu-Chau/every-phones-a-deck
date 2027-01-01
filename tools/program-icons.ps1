# Takes the icons of installed programs for the buttons and saves them as pictures.
# They belong to those programs, so they stay on this PC and out of git.
param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -Namespace Deck -Name Icons -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern uint PrivateExtractIcons(string file, int index, int cx, int cy, IntPtr[] icons, uint[] ids, uint count, uint flags);
[DllImport("user32.dll")]
public static extern bool DestroyIcon(IntPtr icon);
'@

function Save-ProgramIcon([string]$Program, [string]$Name) {
  $icons = New-Object IntPtr[] 1
  $ids = New-Object uint32[] 1
  $count = [Deck.Icons]::PrivateExtractIcons($Program, 0, 128, 128, $icons, $ids, 1, 0)
  if ($count -lt 1 -or $icons[0] -eq [IntPtr]::Zero) { "No icon in $Program"; return }
  $icon = [System.Drawing.Icon]::FromHandle($icons[0])
  $picture = $icon.ToBitmap()
  $picture.Save((Join-Path $Folder "$Name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $picture.Dispose(); $icon.Dispose(); [void][Deck.Icons]::DestroyIcon($icons[0])
  "Saved the icon for $Name"
}

New-Item -ItemType Directory -Force $Folder | Out-Null
Save-ProgramIcon "$env:SystemRoot\System32\mstsc.exe" 'remote'
Save-ProgramIcon "$env:SystemRoot\explorer.exe" 'files'
Save-ProgramIcon "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" 'edge'
Save-ProgramIcon "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" 'chrome'

# An app from the Store, or a website that is installed as one from Edge or Chrome.
function Save-WebsiteIcon([string[]]$Package, [string]$Title, [string]$Name) {
  $picture = $Package | ForEach-Object { Get-AppxPackage -Name $_ -ErrorAction SilentlyContinue } |
    ForEach-Object { foreach ($one in 'Images', 'Assets') { Join-Path $_.InstallLocation "$one\Square44x44Logo.targetsize-256.png" } } | Where-Object { Test-Path $_ } | Select-Object -Last 1
  if ($picture) { Copy-Item $picture (Join-Path $Folder "$Name.png") -Force; return "Saved the icon for $Name" }
  $link = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter "$Title.lnk" -ErrorAction SilentlyContinue | Select-Object -First 1
  if (!$link) { return }
  $icon = (New-Object -ComObject WScript.Shell).CreateShortcut($link.FullName).IconLocation -replace ',-?\d+$', ''
  if ($icon -and (Test-Path $icon)) { Save-ProgramIcon $icon $Name }
}
Save-WebsiteIcon 'music.youtube.com-*' 'YouTube Music' 'youtube-music'
Save-WebsiteIcon 'FACEBOOK.FACEBOOK', 'www.facebook.com-*' 'Facebook' 'facebook'
Save-WebsiteIcon 'www.youtube.com-*' 'YouTube' 'youtube'
Save-WebsiteIcon 'www.twitch.tv-*' 'Twitch' 'twitch'
Save-WebsiteIcon 'www.abc.net.au-*' 'ABC News' 'abc-news'
Save-WebsiteIcon 'gemini.google.com-*' 'Gemini' 'gemini'
Save-WebsiteIcon 'Claude' 'Claude' 'claude'

$steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
$list = if ($steam) { Join-Path $steam 'steamapps\libraryfolders.vdf' }
if ($list -and (Test-Path $list)) {
  Select-String -Path $list -Pattern '"path"\s+"([^"]+)"' | ForEach-Object {
    $game = Join-Path ($_.Matches[0].Groups[1].Value -replace '\\\\', '\') 'steamapps\common\dota 2 beta\game\bin\win64\dota2.exe'
    if (Test-Path $game) { Save-ProgramIcon $game 'dota' }
  }
}
