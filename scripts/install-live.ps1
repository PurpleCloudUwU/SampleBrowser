# Links the Sample Browser bridge into Ableton's User Library as a Remote Script.
# A junction (not a copy), so updates in the project reach Live without reinstalling.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'ableton\SampleBrowser'
$scripts = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Ableton\User Library\Remote Scripts'
$target = Join-Path $scripts 'SampleBrowser'

New-Item -ItemType Directory -Force $scripts | Out-Null
if (Test-Path $target) {
  $item = Get-Item $target -Force
  if ($item.LinkType -eq 'Junction') { $item.Delete() } else { throw "$target exists and is not a link – remove it first." }
}
New-Item -ItemType Junction -Path $target -Target $source | Out-Null
Write-Output "linked: $target -> $source"
Write-Output 'Next: restart Live, then Preferences > Link, Tempo & MIDI > Control Surface: SampleBrowser'
