[CmdletBinding()]
param(
    [string]$MaterialMakerExe = $env:MATERIAL_MAKER_EXE,
    [string]$OutputDirectory = '',
    [ValidateRange(1, 600)][int]$TimeoutSeconds = 600,
    [switch]$NativeCLI
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'file-hash.ps1')
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
$installRecord = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'download-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (!$MaterialMakerExe) {
    $MaterialMakerExe = $installRecord.validated.executable
}
if (!$OutputDirectory) {
    $OutputDirectory = Join-Path $projectRoot 'output\creative-tools\material-maker'
}
$MaterialMakerExe = [IO.Path]::GetFullPath($MaterialMakerExe)
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
$source = Join-Path $PSScriptRoot 'temple-stone-wall.ptex'
if (!(Test-Path -LiteralPath $MaterialMakerExe -PathType Leaf)) { throw "Material Maker executable missing: $MaterialMakerExe" }
if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw "Editable fixture missing: $source" }
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
if (Get-ChildItem -LiteralPath $OutputDirectory -File | Where-Object { $_.Extension -in @('.png', '.exr') }) {
    throw 'This export directory already contains textures. Choose a new empty -OutputDirectory to preserve them.'
}

# Only this process and its children use this E: profile. No system environment changes.
$toolVersion = if ($MaterialMakerExe -match 'MaterialMaker-([\d.]+)') { $Matches[1] } else { 'custom' }
$profile = if ($NativeCLI) { Join-Path 'E:\创作工具\profiles' ('MaterialMaker-' + $toolVersion) } else { $installRecord.validated.profile }
New-Item -ItemType Directory -Path $profile -Force | Out-Null
$savedAppData = $env:APPDATA
$savedLocalAppData = $env:LOCALAPPDATA
$savedSteamSetting = $env:NOCTIS_DISABLE_STEAM
$process = $null
try {
    $env:APPDATA = $profile
    $env:LOCALAPPDATA = $profile
    if ($NativeCLI) {
        $executable = $MaterialMakerExe
        $workingDirectory = Split-Path -Parent $MaterialMakerExe
        $arguments = '--export-material --target Blender -o "{0}" "{1}"' -f $OutputDirectory, $source
        $transport = 'stock native CLI (diagnostic only; failed locally for 1.5/1.6/1.7)'
    } else {
        $executable = $installRecord.validated.runtime_executable
        $workingDirectory = $installRecord.validated.source_project
        if (!(Test-Path -LiteralPath $executable -PathType Leaf)) { throw "Godot runtime missing: $executable" }
        if (!(Test-Path -LiteralPath (Join-Path $workingDirectory 'project.godot') -PathType Leaf)) { throw "Material Maker source project missing: $workingDirectory" }
        & (Join-Path $PSScriptRoot 'prepare-source.ps1') -SourceProject $workingDirectory | Out-Null
        $env:NOCTIS_DISABLE_STEAM = '1'
        $prefix = Join-Path $OutputDirectory 'temple-stone-wall'
        $arguments = '--path "{0}" --script "{1}" -- "{2}" "{3}"' -f `
            $workingDirectory.Replace('\','/'), (Join-Path $PSScriptRoot 'export-deferred.gd').Replace('\','/'), `
            $source.Replace('\','/'), $prefix.Replace('\','/')
        $transport = 'Godot CLI invoking official Material Maker source API after initialization (no MCP)'
    }
    $process = Start-Process -FilePath $executable -ArgumentList $arguments `
        -WorkingDirectory $workingDirectory -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput (Join-Path $OutputDirectory 'export.stdout.log') `
        -RedirectStandardError (Join-Path $OutputDirectory 'export.stderr.log')
    # Keep the native process handle open: Windows PowerShell 5.1 otherwise loses ExitCode for a quick child.
    $null = $process.Handle
    if (!$process.WaitForExit($TimeoutSeconds * 1000)) {
        Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
        throw "Material Maker export timed out after $TimeoutSeconds seconds. This process was stopped."
    }
    $process.WaitForExit()
    $process.Refresh()
    if ($process.ExitCode -ne 0) { throw "Material Maker failed with exit code $($process.ExitCode); inspect export logs." }
    $maps = Get-ChildItem -LiteralPath $OutputDirectory -File | Where-Object { $_.Extension -in @('.png', '.exr') -and $_.BaseName.StartsWith('temple-stone-wall_') }
    if (!$maps) { throw 'Material Maker returned success but produced no textures; inspect export logs.' }
    $record = [ordered]@{
        tool = 'Material Maker'; version = $toolVersion; transport = $transport
        executable = $executable; gui_executable = $MaterialMakerExe; source_project = $workingDirectory; source = $source
        source_sha256 = Get-CreativeSha256 -LiteralPath $source
        target = 'Blender'; output = $OutputDirectory; arguments = $arguments
        exit_code = $process.ExitCode; exported_at = (Get-Date).ToString('o')
        files = @($maps | ForEach-Object { [ordered]@{
            name = $_.Name; bytes = $_.Length
            sha256 = Get-CreativeSha256 -LiteralPath $_.FullName
        } })
    }
    $record | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $OutputDirectory 'export-manifest.json') -Encoding UTF8
    $mapNames = [ordered]@{}
    foreach ($entry in @(@('albedo', '_albedo'), @('normal', '_normal'), @('roughness', '_rough'), @('metallic', '_metal'), @('ao', '_occlusion'), @('height', '_displace'))) {
        $map = $maps | Where-Object { $_.BaseName.EndsWith($entry[1]) } | Select-Object -First 1
        if ($map) { $mapNames[$entry[0]] = $map.Name }
    }
    [ordered]@{
        material = 'temple-stone-wall'; tool = 'Material Maker'; version = $toolVersion
        target = 'Blender'; source = $source; maps = $mapNames; transport = $transport
        defaults = [ordered]@{ metallic = 0; roughness = 1; ao = 1 }
        license = 'MIT (bundled Material Maker example, Rodolphe Suescun and contributors)'
        source_url = 'https://github.com/RodZill4/material-maker/blob/1.7/material_maker/examples/stone_wall.ptex'
        color_space = [ordered]@{ albedo = 'sRGB'; normal = 'Non-Color/OpenGL'; roughness = 'Non-Color'; metallic = 'Non-Color'; ao = 'Non-Color'; height = 'Non-Color' }
    } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $OutputDirectory 'pbr-manifest.json') -Encoding UTF8
    $record | ConvertTo-Json -Depth 6
} finally {
    $env:APPDATA = $savedAppData
    $env:LOCALAPPDATA = $savedLocalAppData
    $env:NOCTIS_DISABLE_STEAM = $savedSteamSetting
    if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
}
