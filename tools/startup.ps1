# Makes the startup app start with Windows, and starts it now.
# With -Remove it no longer starts with Windows. Settings > Apps > Startup can also switch it off.
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$folder = 'E:\Tools\phone-deck'
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'Phone deck.lnk'
if ($Remove) {
  if (Test-Path $link) { Remove-Item $link }
  "The phone deck no longer starts with Windows."
  return
}
if (-not (Test-Path "$folder\current.txt")) { throw 'Make a release first: node tools/release.js' }
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$shortcut.TargetPath = 'C:\Program Files\AutoHotkey\v2\AutoHotkey64.exe'
$shortcut.Arguments = "`"$folder\phone-deck.ahk`""
$shortcut.WorkingDirectory = $folder
$shortcut.IconLocation = "$folder\deck.ico"
$shortcut.Description = 'Phone deck'
$shortcut.Save()
Start-Process explorer.exe "`"$link`""   # opened by Windows itself, so it doesn't end with this window
"The phone deck starts with Windows now, and is starting."
