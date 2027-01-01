# Downloads Google's Android tools, after asking, and checks that the files are the right ones.
#   tools\download.ps1 phone-tool   what the PC needs to reach the phone
#   tools\download.ps1 app-tools    only for building the Android app
param([Parameter(Mandatory)][ValidateSet('phone-tool', 'app-tools')][string]$What)
$ErrorActionPreference = 'Stop'
$places = & "$PSScriptRoot\deck.ps1" places | ConvertFrom-Json
$packages = @{
  'phone-tool' = @(
    @{ File = 'platform-tools_r37.0.3-win.zip'; Bytes = 8188601; Hash = '89d108360a3bf2924d3bea837239edaccc22fd6ff5befd3787c4348a9fe4f09d'; To = Split-Path $places.adb }
  )
  'app-tools' = @(
    @{ File = 'build-tools_r37_windows.zip'; Bytes = 61077164; Hash = '68075aa319ed8a01cf1a565ed1e61a3c1a801dd49191c35851248dc293c33b1a'; To = "$($places.android)\build-tools\37.0.0" }
    @{ File = 'platform-30_r03.zip'; Bytes = 52328361; Hash = 'f3f5b75744dbf6ee6ed3e8174a71e513bfee502d0bc3463ea97e517bff68d84e'; To = "$($places.android)\platforms\android-30" }
  )
}
$needed = @($packages[$What] | Where-Object { -not (Test-Path $_.To) })
if (-not $needed) { 'Already here.'; return }

$size = [math]::Round(($needed | ForEach-Object { $_.Bytes } | Measure-Object -Sum).Sum / 1MB)
Write-Host "This downloads $size MB from Google (dl.google.com) to $(if ($What -eq 'app-tools') { $places.android } else { Split-Path $needed[0].To })."
Write-Host "Google's licence for it: https://developer.android.com/studio/terms"
if ((Read-Host 'Do you accept the licence and want to download it? (y/n)') -notmatch '^y') { throw 'Nothing was downloaded.' }

foreach ($package in $needed) {
  $work = "$($package.To).new"
  if (Test-Path $work) { Remove-Item -Recurse -Force $work }
  New-Item -ItemType Directory -Force $work | Out-Null
  $zip = "$work\$($package.File)"
  curl.exe --fail --location --progress-bar --output $zip "https://dl.google.com/android/repository/$($package.File)"
  if ($LASTEXITCODE) { throw 'The download failed. Check the internet connection and try again.' }
  if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $package.Hash) { throw "$($package.File) is not the file it should be, so it is not used." }
  New-Item -ItemType Directory "$work\unpacked" | Out-Null
  & "$env:SystemRoot\System32\tar.exe" -xf $zip -C "$work\unpacked"
  if ($LASTEXITCODE) { throw "$($package.File) could not be unpacked." }
  Move-Item (Get-ChildItem "$work\unpacked" -Directory | Select-Object -First 1).FullName $package.To   # each zip holds one folder
  Remove-Item -Recurse -Force $work
  Write-Host "Ready: $($package.To)"
}
