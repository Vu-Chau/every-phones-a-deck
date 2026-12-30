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

# Index: which icon in the program, or minus its number there. Zoom makes a very small one larger in
# sharp steps.
function Save-ProgramIcon([string]$Program, [string]$Name, [int]$Index = 0, [int]$Size = 128, [int]$Zoom = 1) {
  $icons = New-Object IntPtr[] 1
  $ids = New-Object uint32[] 1
  $count = [Deck.Icons]::PrivateExtractIcons($Program, $Index, $Size, $Size, $icons, $ids, 1, 0)
  if ($count -lt 1 -or $icons[0] -eq [IntPtr]::Zero) { "No icon in $Program"; return }
  $icon = [System.Drawing.Icon]::FromHandle($icons[0])
  $picture = $icon.ToBitmap()
  if ($Zoom -gt 1) {
    $small = $picture
    $picture = New-Object System.Drawing.Bitmap ($Size * $Zoom), ($Size * $Zoom)
    $canvas = [System.Drawing.Graphics]::FromImage($picture)
    $canvas.InterpolationMode = 'NearestNeighbor'
    $canvas.PixelOffsetMode = 'Half'
    $canvas.DrawImage($small, 0, 0, $picture.Width, $picture.Height)
    $canvas.Dispose(); $small.Dispose()
  }
  $picture.Save((Join-Path $Folder "$Name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $picture.Dispose(); $icon.Dispose(); [void][Deck.Icons]::DestroyIcon($icons[0])
  "Saved the icon for $Name"
}

New-Item -ItemType Directory -Force $Folder | Out-Null
Save-ProgramIcon "$env:SystemRoot\System32\mstsc.exe" 'remote'
Save-ProgramIcon "$env:SystemRoot\explorer.exe" 'files'
Save-ProgramIcon "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" 'edge'
Save-ProgramIcon "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" 'chrome'

# UniKey is a single file that can be anywhere, so ask Windows where: it is running, or starts with Windows.
$unikey = Get-Process UniKeyNT -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path
if (-not $unikey) { $unikey = "$((Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).UniKey)".Trim('"') }
if ($unikey -and (Test-Path $unikey)) {
  Save-ProgramIcon $unikey 'unikey' -Index -101 -Size 48
  Save-ProgramIcon $unikey 'unikey-v' -Index -129 -Size 16 -Zoom 16
  Save-ProgramIcon $unikey 'unikey-e' -Index -130 -Size 16 -Zoom 16
}

# YouTube Music, when it is installed as an app from Edge or Chrome.
$music = Get-AppxPackage -Name 'music.youtube.com-*' -ErrorAction SilentlyContinue |
  ForEach-Object { Join-Path $_.InstallLocation 'Images\Square44x44Logo.targetsize-256.png' } | Where-Object { Test-Path $_ } | Select-Object -Last 1
$link = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Recurse -Filter 'YouTube Music*.lnk' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($music) { Copy-Item $music (Join-Path $Folder 'youtube-music.png') -Force; 'Saved the icon for youtube-music' }
elseif ($link) {
  $icon = (New-Object -ComObject WScript.Shell).CreateShortcut($link.FullName).IconLocation -replace ',-?\d+$', ''
  if ($icon -and (Test-Path $icon)) { Save-ProgramIcon $icon 'youtube-music' }
}

$steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
$list = if ($steam) { Join-Path $steam 'steamapps\libraryfolders.vdf' }
if ($list -and (Test-Path $list)) {
  Select-String -Path $list -Pattern '"path"\s+"([^"]+)"' | ForEach-Object {
    $game = Join-Path ($_.Matches[0].Groups[1].Value -replace '\\\\', '\') 'steamapps\common\dota 2 beta\game\bin\win64\dota2.exe'
    if (Test-Path $game) { Save-ProgramIcon $game 'dota' }
  }
}
