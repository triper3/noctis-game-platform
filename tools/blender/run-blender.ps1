param(
    [ValidateSet('Build', 'Validate', 'Open', 'WorldBuild', 'WorldValidate', 'WorldOpen', 'CinematicBuild', 'CinematicValidate', 'CinematicOpen')][string]$Mode = 'Build',
    [string]$Executable = $env:BLENDER_EXE
)
$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
if (-not $Executable) {
    $localConfig = Join-Path $PSScriptRoot 'blender.local'
    if (Test-Path -LiteralPath $localConfig) { $Executable = (Get-Content -LiteralPath $localConfig -Raw).Trim() }
}
if (-not $Executable) {
    $candidate = Get-Command blender -ErrorAction SilentlyContinue
    if ($candidate) { $Executable = $candidate.Source }
}
if (-not $Executable) {
    $roots = @('D:\blender', 'C:\Program Files\Blender Foundation', 'D:\Program Files\Blender Foundation')
    $found = foreach ($directory in $roots) {
        if (Test-Path -LiteralPath $directory) {
            Get-ChildItem -LiteralPath $directory -Filter blender.exe -File -Recurse -ErrorAction SilentlyContinue
        }
    }
    $first = $found | Sort-Object FullName -Descending | Select-Object -First 1
    if ($first) { $Executable = $first.FullName }
}
if (-not $Executable -or -not (Test-Path -LiteralPath $Executable -PathType Leaf)) {
    throw '没有找到 Blender。设置 BLENDER_EXE，或使用 -Executable 指定 blender.exe；安装地址：https://www.blender.org/download/'
}
$Executable = (Resolve-Path -LiteralPath $Executable).Path
Write-Host "Blender: $Executable"
if ($Mode -eq 'CinematicOpen') {
    $blend = Join-Path $projectRoot 'assets\blender\temple-cinematic\temple-cinematic.blend'
    if (-not (Test-Path -LiteralPath $blend)) { throw '先执行 CinematicBuild 生成第一人称神庙模型。' }
    Start-Process -FilePath $Executable -ArgumentList ('"' + $blend + '"') -WindowStyle Hidden
    return
} elseif ($Mode -eq 'CinematicBuild' -or $Mode -eq 'CinematicValidate') {
    $cinematicScript = if ($Mode -eq 'CinematicBuild') { 'build_temple_cinematic.py' } else { 'validate_temple_cinematic.py' }
    & $Executable --background --factory-startup --python-exit-code 1 --python (Join-Path $PSScriptRoot $cinematicScript)
} elseif ($Mode -eq 'WorldOpen') {
    $blend = Join-Path $projectRoot 'assets\blender\temple3d\temple-world.blend'
    if (-not (Test-Path -LiteralPath $blend)) { throw '先执行 WorldBuild 生成神庙模型。' }
    & $Executable $blend
} elseif ($Mode -eq 'WorldBuild' -or $Mode -eq 'WorldValidate') {
    $worldScript = if ($Mode -eq 'WorldBuild') { 'build_temple_world.py' } else { 'validate_temple_world.py' }
    & $Executable --background --factory-startup --python-exit-code 1 --python (Join-Path $PSScriptRoot $worldScript)
} elseif ($Mode -eq 'Open') {
    $blend = Join-Path $projectRoot 'assets\blender\temple-stone-key.blend'
    if (-not (Test-Path -LiteralPath $blend)) { throw '先执行 Build 生成模型源文件。' }
    & $Executable $blend
} elseif ($Mode -eq 'Validate') {
    & $Executable --background --factory-startup --python-exit-code 1 --python (Join-Path $PSScriptRoot 'validate_stone_key.py') -- $projectRoot
} else {
    & $Executable --background --factory-startup --python-exit-code 1 --python (Join-Path $PSScriptRoot 'build_stone_key.py') -- --project-root $projectRoot
}
if ($LASTEXITCODE -ne 0) { throw "Blender 执行失败，退出码 $LASTEXITCODE" }
