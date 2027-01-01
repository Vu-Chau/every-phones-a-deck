# Makes the deck start with Windows, puts the app to change the buttons in the Start menu, and
# starts the deck when it isn't running.
#   -NotWithWindows   everything except starting with Windows
#   -Remove           takes both away again
# A task starts it right at the sign-in. Windows gets to shortcuts in the Startup folder only after all other programs
# there, which can take minutes. Where nobody may make a task, such as on some company PCs, it is a shortcut after all.
# For a trial, DECK_SHORTCUTS names a folder that gets the shortcuts instead, so the deck that runs every day keeps its own.
# No task then, because there is only one with this name.
param([switch]$Remove, [switch]$NotWithWindows)
$ErrorActionPreference = 'Stop'
$places = & "$PSScriptRoot\deck.ps1" places | ConvertFrom-Json
$folder = $places.deck
$trial = $env:DECK_SHORTCUTS
$startup = Join-Path $(if ($trial) { $trial } else { [Environment]::GetFolderPath('Startup') }) 'Phone deck.lnk'
$app = Join-Path $(if ($trial) { $trial } else { [Environment]::GetFolderPath('Programs') }) 'Phone deck buttons.lnk'
$task = 'Phone deck'
function Remove-FromStart {
  if (-not $trial) { Get-ScheduledTask $task -TaskPath '\' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false }
  if (Test-Path $startup) { Remove-Item $startup }
}
if ($Remove) {
  Remove-FromStart
  if (Test-Path $app) { Remove-Item $app }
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
# Returns whether Windows took it.
function Save-Task {
  try {
    $who = [Security.Principal.WindowsIdentity]::GetCurrent().Name
    # Without these, Windows would stop it after three days or on a battery. And it, and every program that a button
    # opens, would get less of the processor than others: that is what 4 is for, the usual is 7.
    $how = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -Priority 4
    $what = New-ScheduledTaskAction -Execute "`"$folder\Phone deck.exe`"" -WorkingDirectory $folder
    $as = New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask $task -TaskPath '\' -Action $what -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $who) -Settings $how -Principal $as -Description 'Starts the phone deck when you sign in' -Force | Out-Null
    return $true
  } catch { return $false }
}
if ($NotWithWindows) {
  Remove-FromStart
  $deck = "$folder\Start the deck.lnk"
} elseif (-not $trial -and (Save-Task)) {
  if (Test-Path $startup) { Remove-Item $startup } # or it would start twice
  $deck = ''
} else { $deck = $startup }
if ($deck) { Save-Shortcut $deck "$folder\Phone deck.exe" '' 'Phone deck' }
Save-Shortcut $app "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe" "--app=http://localhost:$($places.port + 2)/" 'Choose what the buttons on the phone do'
if ($NotWithWindows) { "To start the deck, open 'Start the deck' in $folder." } else { 'The phone deck starts when you sign in to Windows.' }
"'Phone deck buttons' is in the Start menu."

# 127.0.0.1 and not localhost: Windows first tries another address for that name, which takes too long.
try { $running = (Invoke-WebRequest "http://127.0.0.1:$($places.port)/version" -UseBasicParsing -TimeoutSec 2).Content } catch { $running = '' }
if ($running) { "It is already running ($running)." }
else {
  # Opened by Windows itself, so it doesn't end with this window. A trial has to get its own port and folder from here.
  if ($trial) { Start-Process "$folder\Phone deck.exe" } elseif (-not $deck) { Start-ScheduledTask $task } else { Start-Process explorer.exe "`"$deck`"" }
  'It is starting now.'
}
