# Makes the deck start with Windows, puts the app to change the buttons in the Start menu, and
# starts the deck when it isn't running. With -Remove, both are taken away again.
# Settings > Apps > Startup can also switch the first one off.
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$folder = 'E:\Tools\phone-deck'
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Phone deck.lnk'
$app = Join-Path ([Environment]::GetFolderPath('Programs')) 'Phone deck buttons.lnk'
if ($Remove) {
  foreach ($link in $startup, $app) { if (Test-Path $link) { Remove-Item $link } }
  "The phone deck no longer starts with Windows, and its app is out of the Start menu."
  return
}
if (-not (Test-Path "$folder\current.txt")) { throw 'Make a release first: node tools/release.js' }

function Save-Shortcut([string]$Link, [string]$Program, [string]$Arguments, [string]$Description) {
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($Link)
  $shortcut.TargetPath = $Program
  $shortcut.Arguments = $Arguments
  $shortcut.WorkingDirectory = $folder
  $shortcut.IconLocation = "$folder\deck.ico"
  $shortcut.Description = $Description
  $shortcut.Save()
}
Save-Shortcut $startup 'C:\Program Files\AutoHotkey\v2\AutoHotkey64.exe' "`"$folder\phone-deck.ahk`"" 'Phone deck'
Save-Shortcut $app "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" '--app=http://localhost:8486/' 'Choose what the buttons on the phone do'
"The phone deck starts with Windows, and 'Phone deck buttons' is in the Start menu."

# 127.0.0.1 and not localhost: Windows first tries another address for that name, which takes too long.
try { $running = (Invoke-WebRequest 'http://127.0.0.1:8484/version' -UseBasicParsing -TimeoutSec 2).Content } catch { $running = '' }
if ($running) { "It is already running ($running)." }
else {
  Start-Process explorer.exe "`"$startup`""   # opened by Windows itself, so it doesn't end with this window
  'It is starting now.'
}
