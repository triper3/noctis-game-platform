[CmdletBinding()]
param(
    [ValidateSet('Menu', 'Status', 'Krita', 'MaterialMaker', 'Blender', 'Rigify', 'Validate', 'Preview')]
    [string]$Mode = 'Status'
)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))

function Invoke-CreativeScript([string]$Script, [string[]]$ToolArguments) {
    if (!(Test-Path -LiteralPath $Script -PathType Leaf)) { throw "工具入口未找到：$Script" }
    $savedModulePath = $env:PSModulePath
    try {
        # npm can inherit PowerShell Core's module path. Prioritize Windows PowerShell's
        # compatible built-in modules only for the Windows PowerShell child.
        $windowsModules = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\Modules'
        $env:PSModulePath = $windowsModules + ';' + $savedModulePath
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Script @ToolArguments
        if ($LASTEXITCODE -ne 0) { throw "制作工具执行失败：$Script ($LASTEXITCODE)" }
    } finally { $env:PSModulePath = $savedModulePath }
}

function Invoke-FreeBlender([string]$MapManifest) {
    $blenderExe = $env:BLENDER_EXE
    if (!$blenderExe) {
        $blenderExe = (Get-Content -LiteralPath (Join-Path $projectRoot 'tools\blender\blender.local') -Raw).Trim()
    }
    if (!(Test-Path -LiteralPath $blenderExe -PathType Leaf)) { throw '请先配置已有 Blender，或设置 BLENDER_EXE。' }
    $blenderArguments = @('--background', '--factory-startup', '--python-exit-code', '1', '--python',
        (Join-Path $PSScriptRoot 'validate-blender.py'), '--', '--project', $projectRoot)
    if ($MapManifest) { $blenderArguments += @('--maps', $MapManifest) }
    & $blenderExe @blenderArguments
    if ($LASTEXITCODE -ne 0) { throw "Blender 验证失败：$LASTEXITCODE" }
}

function Prepare-WebMaterial([string]$ExportManifest) {
    $blenderExe = $env:BLENDER_EXE
    if (!$blenderExe) { $blenderExe = (Get-Content -LiteralPath (Join-Path $projectRoot 'tools\blender\blender.local') -Raw).Trim() }
    if (!(Test-Path -LiteralPath $blenderExe -PathType Leaf)) { throw 'Blender 可执行文件未找到。' }
    & $blenderExe --background --factory-startup --python-exit-code 1 --python (Join-Path $PSScriptRoot 'prepare-material.py') -- --manifest $ExportManifest
    if ($LASTEXITCODE -ne 0) { throw '网页 PBR 贴图准备失败。' }
}

if ($Mode -eq 'Menu') {
    Write-Host 'NOCTIS 免费创作工具'
    Write-Host '1  Blender 建模（打开神庙与主角）'
    Write-Host '2  Krita 贴图绘制'
    Write-Host '3  Material Maker 材质节点'
    Write-Host '4  Three.js 网页模型预览（仅本机）'
    Write-Host '5  检查已接入工具'
    Write-Host '6  验证完整免费制作流程'
    $choice = Read-Host '输入编号，回车退出'
    $menuModes = @{ '1' = 'Blender'; '2' = 'Krita'; '3' = 'MaterialMaker'; '4' = 'Preview'; '5' = 'Status'; '6' = 'Validate' }
    if (!$menuModes.ContainsKey($choice)) { exit 0 }
    $Mode = $menuModes[$choice]
}

switch ($Mode) {
    'Status' {
        foreach ($relative in @('krita\download-manifest.json', 'material-maker\download-manifest.json')) {
            $manifestPath = Join-Path $PSScriptRoot $relative
            if (!(Test-Path -LiteralPath $manifestPath)) { throw "下载记录未找到：$manifestPath" }
            $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
            $manifest | ConvertTo-Json -Depth 8
        }
        Write-Host 'Blender 配置：'
        Get-Content -LiteralPath (Join-Path $projectRoot 'tools\blender\blender.local')
        Write-Host 'Three.js 在项目 node_modules 中；接入方式为脚本/CLI/素材文件，不是 MCP 服务。'
    }
    'Krita' { Invoke-CreativeScript (Join-Path $PSScriptRoot 'krita\run-krita.ps1') @('-Mode', 'Open') }
    'MaterialMaker' { Invoke-CreativeScript (Join-Path $PSScriptRoot 'material-maker\run-material-maker.ps1') @('-Mode', 'Open') }
    'Blender' { Invoke-CreativeScript (Join-Path $projectRoot 'tools\blender\run-blender.ps1') @('-Mode', 'WorldOpen') }
    'Rigify' { Invoke-FreeBlender '' }
    'Validate' {
        Invoke-CreativeScript (Join-Path $PSScriptRoot 'krita\run-krita.ps1') @('-Mode', 'Validate')
        Invoke-CreativeScript (Join-Path $PSScriptRoot 'material-maker\run-material-maker.ps1') @('-Mode', 'Validate')
        $exportManifest = Join-Path $projectRoot 'output\creative-tools\material-maker\pbr-manifest.json'
        if (!(Test-Path -LiteralPath $exportManifest)) { throw '真实材质导出清单未找到。' }
        Prepare-WebMaterial $exportManifest
        $mapManifest = Join-Path $projectRoot 'output\creative-tools\material-maker\maps.json'
        if (!(Test-Path -LiteralPath $mapManifest)) { throw '材质贴图 maps.json 未找到，先执行 Material Maker 导出。' }
        Invoke-FreeBlender $mapManifest
        Push-Location $projectRoot
        try {
            & npm.cmd run asset:build
            if ($LASTEXITCODE -ne 0) { throw '网页素材预览构建失败。' }
        } finally { Pop-Location }
        Write-Host '免费制作工具验证通过。运行报告保存在 output\creative-tools。'
    }
    'Preview' {
        Push-Location $projectRoot
        try {
            & npm.cmd run asset:dev
            if ($LASTEXITCODE -ne 0) { throw '模型预览启动失败。' }
        } finally { Pop-Location }
    }
}
