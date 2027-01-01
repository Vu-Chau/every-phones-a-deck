# Makes the deck start with Windows, puts the app to change the buttons in the Start menu, and
# starts the deck when it isn't running.
#   -NotWithWindows   everything except starting with Windows
#   -Remove           takes both away again
# Settings > Apps > Startup can also switch the first one off.
# For a trial, DECK_SHORTCUTS names a folder that gets the shortcuts instead, so the deck that runs every day keeps its own.
param([switch]$Remove, [switch]$NotWithWindows)
$ErrorActionPreference = 'Stop'
$places = & "$PSScriptRoot\deck.ps1" places | ConvertFrom-Json
$folder = $places.deck
$trial = $env:DECK_SHORTCUTS
$startup = Join-Path $(if ($trial) { $trial } else { [Environment]::GetFolderPath('Startup') }) 'Phone deck.lnk'
$app = Join-Path $(if ($trial) { $trial } else { [Environment]::GetFolderPath('Programs') }) 'Phone deck buttons.lnk'
if ($Remove) {
  foreach ($link in $startup, $app) { if (Test-Path $link) { Remove-Item $link } }
  "The phone deck no longer starts with Windows, and its app is out of the Start menu."
  return
}
if (-not (Test-Path "$folder\current.txt")) { throw 'Make a release first: tools\deck.cmd release' }

function Save-Shortcut([string]$Link, [string]$Program, [string]$Arguments, [string]$Description) {
  $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($Link)
  $shortcut.TargetPath = $Program
  $shortcut.Arguments = $Arguments
  $shortcut.WorkingDirectory = $folder
  $shortcut.IconLocation = "$folder\deck.ico"
  $shortcut.Description = $Description
  $shortcut.Save()
}
$deck = $startup
if ($NotWithWindows) {
  if (Test-Path $startup) { Remove-Item $startup }
  $deck = "$folder\Start the deck.lnk"
}
Save-Shortcut $deck "$folder\Phone deck.exe" '' 'Phone deck'
Save-Shortcut $app "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" "--app=http://localhost:$($places.port + 2)/" 'Choose what the buttons on the phone do'
if ($NotWithWindows) { "To start the deck, open 'Start the deck' in $folder." } else { 'The phone deck starts with Windows.' }
"'Phone deck buttons' is in the Start menu."

# 127.0.0.1 and not localhost: Windows first tries another address for that name, which takes too long.
try { $running = (Invoke-WebRequest "http://127.0.0.1:$($places.port)/version" -UseBasicParsing -TimeoutSec 2).Content } catch { $running = '' }
if ($running) { "It is already running ($running)." }
else {
  # Opened by Windows itself, so it doesn't end with this window. A trial has to get its own port and folder from here.
  if ($trial) { Start-Process "$folder\Phone deck.exe" } else { Start-Process explorer.exe "`"$deck`"" }
  'It is starting now.'
}
