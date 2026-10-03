[CmdletBinding()]
param(
    [ValidateSet('Validate', 'Export', 'Open')][string]$Mode = 'Validate',
    [string]$OutputDirectory = '',
    [string]$MaterialMakerExe = $env:MATERIAL_MAKER_EXE
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'file-hash.ps1')
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
if (!$OutputDirectory) { $OutputDirectory = Join-Path $projectRoot 'output\creative-tools\material-maker' }
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
if (!$MaterialMakerExe) {
    $installation = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'download-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $MaterialMakerExe = $installation.validated.executable
}
if (!$MaterialMakerExe -or !(Test-Path -LiteralPath $MaterialMakerExe -PathType Leaf)) { throw 'Validated Material Maker executable is not available.' }

switch ($Mode) {
    'Export' { & (Join-Path $PSScriptRoot 'export-example.ps1') -MaterialMakerExe $MaterialMakerExe -OutputDirectory $OutputDirectory }
    'Open' {
        # Interactive entry point requested by the user. This opens the editable material.
        $savedAppData = $env:APPDATA
        $savedLocalAppData = $env:LOCALAPPDATA
        $toolVersion = if ($MaterialMakerExe -match 'MaterialMaker-([\d.]+)') { $Matches[1] } else { 'custom' }
        $profile = Join-Path 'E:\创作工具\profiles' ('MaterialMaker-' + $toolVersion)
        New-Item -ItemType Directory -Path $profile -Force | Out-Null
        try {
            $env:APPDATA = $profile
            $env:LOCALAPPDATA = $profile
            Start-Process -FilePath $MaterialMakerExe -ArgumentList ('"{0}"' -f (Join-Path $PSScriptRoot 'temple-stone-wall.ptex')) `
                -WorkingDirectory (Split-Path -Parent $MaterialMakerExe) | Out-Null
        } finally {
            $env:APPDATA = $savedAppData
            $env:LOCALAPPDATA = $savedLocalAppData
        }
    }
    'Validate' {
        $record = Get-Content -LiteralPath (Join-Path $OutputDirectory 'export-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($record.exit_code -ne 0) { throw 'The recorded export did not succeed.' }
        foreach ($file in $record.files) {
            $path = Join-Path $OutputDirectory $file.name
            if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing exported texture: $($file.name)" }
            if ((Get-Item -LiteralPath $path).Length -ne $file.bytes) { throw "Texture byte count changed: $($file.name)" }
            if ((Get-CreativeSha256 -LiteralPath $path) -ne $file.sha256) { throw "Texture hash changed: $($file.name)" }
        }
        $maps = Get-Content -LiteralPath (Join-Path $OutputDirectory 'pbr-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
        [ordered]@{ tool='Material Maker'; version=$record.version; transport=$record.transport; export_success=$true; files_checked=@($record.files).Count; pbr_maps=$maps.maps; source=$record.source; output=$OutputDirectory } | ConvertTo-Json -Depth 6
    }
}
