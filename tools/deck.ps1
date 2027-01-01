# Runs one of the deck's own tools, such as: tools\deck.cmd check
# A ready copy has them as deck-tool.exe. In the source, Rust builds them first. Without a word it says which there are.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$tool = "$root\deck-tool.exe"
if (-not (Test-Path $tool)) {
  $settings = "$root\settings.local.json"
  $cargo = if (Test-Path $settings) { (Get-Content $settings -Raw -Encoding UTF8 | ConvertFrom-Json).places.cargo }
  if (-not $cargo) { $cargo = 'cargo' }
  if (-not (Get-Command $cargo -ErrorAction SilentlyContinue)) {
    throw 'This folder holds only the source, without the programs. Get phone-deck.zip from the newest release on GitHub instead, or install Rust to build them yourself. docs\setup.md says how.'
  }
  & $cargo build --quiet --release --bin deck-tool --manifest-path "$root\rust\Cargo.toml" --target-dir "$root\build\rust"
  if ($LASTEXITCODE) { throw 'Rust can not build the tools. The lines above say why.' }
  $tool = "$root\build\rust\release\deck-tool.exe"
}
& $tool @args
