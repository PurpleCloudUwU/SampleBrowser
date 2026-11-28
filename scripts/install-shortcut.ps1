# Creates "Sample Browser" shortcuts on the Desktop and in the Start menu.
# They start the built app (release\Sample Browser\Sample Browser.exe, made by `npm run build:app`).
# Without a build they start the project in development mode instead. Run again after moving the project folder.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$built = Join-Path $root 'release\Sample Browser\Sample Browser.exe'
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$icon = Join-Path $root 'build\icon.ico'

if (Test-Path $built) {
  $target = $built
  $arguments = ''
  $workdir = Split-Path -Parent $built
  $mode = 'built app'
} elseif (Test-Path $electron) {
  $target = $electron
  $arguments = '"' + $root + '"'
  $workdir = $root
  $mode = 'development mode (run npm run build:app for the finished app)'
} else {
  throw "Nothing to start. Run 'npm install' and 'npm run build:app' in $root first."
}

$shell = New-Object -ComObject WScript.Shell
$places = @(
  [Environment]::GetFolderPath('Desktop'),
  [Environment]::GetFolderPath('Programs')   # Start menu
)
foreach ($dir in $places) {
  $lnk = Join-Path $dir 'Sample Browser.lnk'
  $s = $shell.CreateShortcut($lnk)
  $s.TargetPath = $target
  $s.Arguments = $arguments
  $s.WorkingDirectory = $workdir
  if (Test-Path $icon) { $s.IconLocation = "$icon,0" }
  $s.Description = 'Sample Browser'
  $s.Save()
  Write-Output "created: $lnk ($mode)"
}
