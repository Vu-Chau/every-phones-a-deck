# Sets up the phone deck step by step, and says what to do when something is missing. It can be run
# again at any time: what is there already stays. With -App it builds the Android app instead, and
# with -Wifi it lets the phone work without the cable.
param([switch]$App, [switch]$Wifi)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
function Say([string]$Text, [string]$Colour = 'Gray') { Write-Host $Text -ForegroundColor $Colour }
function Stop-Here([string]$Text) { Say "`n$Text" 'Yellow'; exit 1 }

# Whether every account on this PC can change this folder. That is so for new folders in C:\ and on
# other drives. Someone with another account could then make the deck run something else.
function Test-OpenToOthers([string]$Folder) {
  $others = 'S-1-1-0', 'S-1-5-11', 'S-1-5-32-545' # Everyone, everyone who signed in, Users
  foreach ($rule in (Get-Acl $Folder).GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
    $canChange = $rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::WriteData
    if ($rule.AccessControlType -eq 'Allow' -and $canChange -and $others -contains $rule.IdentityReference.Value) { return $true }
  }
  return $false
}

# Waits until the phone is connected and has allowed this PC.
function Wait-ForPhone([string]$Adb) {
  $said = ''
  for ($i = 0; $i -lt 300; $i++) {
    $list = (& $Adb devices) -join "`n"
    if ($list -match "\tdevice") { Say 'The phone is connected.' 'Green'; return $true }
    $now = if ($list -match "\tunauthorized") { 'Look at the phone: tick "Always allow from this computer", then tap Allow.' }
      else { 'Now connect the phone with its cable. USB debugging must be on; the guide shows how.' }
    if ($now -ne $said) { Say $now 'Cyan'; $said = $now }
    Start-Sleep -Seconds 1
  }
  return $false
}

try {
  $deck = "$PSScriptRoot\deck.ps1"
  $places = & $deck places | ConvertFrom-Json
  if (-not $places) { Stop-Here 'The project can not start. The lines above say why.' }

  if ($Wifi) {
    Say "`n1. The phone" 'White'
    if (-not $places.adbReady -or -not (Test-Path "$($places.deck)\current.txt")) { Stop-Here 'Double-click "Set up.cmd" first.' }
    if (-not (Wait-ForPhone $places.adb)) { Stop-Here 'No phone yet. Double-click this file again when it is connected.' }
    Say "`n2. Wi-Fi" 'White'
    & $deck wifi
    if ($LASTEXITCODE) { Stop-Here 'It does not work over Wi-Fi yet. The lines above say why.' }
    Say "`nDone." 'Green'
    exit
  }

  if ($App) {
    Say "`n1. Google's Android build tools" 'White'
    & "$PSScriptRoot\download.ps1" app-tools
    Say "`n2. The phone" 'White'
    if (-not $places.adbReady) { Stop-Here 'Double-click "Set up.cmd" first.' }
    if (-not (Wait-ForPhone $places.adb)) { Stop-Here 'No phone yet. Double-click this file again when it is connected.' }
    Say "`n3. The app" 'White'
    & $deck app
    if ($LASTEXITCODE) { Stop-Here 'The app is not on the phone. The lines above say why.' }
    Say "`nDone." 'Green'
    exit
  }

  Say "`n1. Google's phone tool" 'White'
  & "$PSScriptRoot\download.ps1" phone-tool

  Say "`n2. The deck" 'White'
  if (Test-OpenToOthers $PWD.Path) {
    Say 'Every account on this PC can change this folder, and with it what the deck does.' 'Yellow'
    Say "If someone else has an account here, close this window, move the folder to $env:USERPROFILE and double-click this file there." 'Yellow'
  }
  & $deck release --from-setup
  if ($LASTEXITCODE -and -not (Test-Path "$($places.deck)\current.txt")) { Stop-Here 'The deck is not ready. The lines above say why.' }
  $always = (Read-Host 'Start the deck by itself whenever you sign in to Windows? (y/n)') -match '^y'
  & "$PSScriptRoot\startup.ps1" -NotWithWindows:(-not $always)

  Say "`n3. The phone" 'White'
  if (-not (Wait-ForPhone $places.adb)) { Stop-Here 'No phone yet. That is fine: connect it later, and the deck opens on it by itself.' }
  Say "`nDone. The buttons appear on the phone within about ten seconds." 'Green'
  Say 'To choose what each button does, click the icon with four coloured squares near the clock.' 'Green'
} catch {
  Stop-Here $_.Exception.Message
}
