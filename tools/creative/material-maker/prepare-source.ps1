[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$SourceProject)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'file-hash.ps1')
$steamScript = Join-Path $SourceProject 'material_maker\steam.gd'
$source = [IO.File]::ReadAllText($steamScript)
$guard = 'OS.get_environment("NOCTIS_DISABLE_STEAM")'
if (!$source.Contains($guard)) {
    $newline = if ($source.Contains("`r`n")) { "`r`n" } else { "`n" }
    $needle = 'func _ready():' + $newline
    if (!$source.Contains($needle)) { throw 'The official Steam hook signature changed; do not patch this source automatically.' }
    $replacement = $needle + "`tif $guard == `"1`":$newline`t`treturn$newline"
    [IO.File]::WriteAllText($steamScript, $source.Replace($needle,$replacement), (New-Object Text.UTF8Encoding($false)))
}
[ordered]@{source=$SourceProject;local_patch='optional Steam startup bypass only when NOCTIS_DISABLE_STEAM=1';script=$steamScript;sha256=Get-CreativeSha256 -LiteralPath $steamScript} | ConvertTo-Json
