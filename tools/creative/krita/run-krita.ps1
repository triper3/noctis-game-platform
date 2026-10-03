[CmdletBinding()]
param(
    [ValidateSet('Open', 'Export', 'Validate')]
    [string]$Mode = 'Validate',
    [string]$InputFile,
    [string]$OutputFile,
    [string]$ExePath,
    [ValidateRange(1, 600)]
    [int]$TimeoutSeconds = 90
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..'))
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'download-manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $ExePath) { $ExePath = $env:KRITA_EXE }
if (-not $ExePath) { $ExePath = $manifest.defaultExecutable }
if (-not (Test-Path -LiteralPath $ExePath -PathType Leaf)) {
    throw 'Krita executable missing. Set KRITA_EXE or pass -ExePath to an official portable installation.'
}
$ExePath = (Resolve-Path -LiteralPath $ExePath).Path

function ConvertTo-WindowsArgument([string]$Value) {
    $encoded = [regex]::Replace($Value, '(\\*)"', '$1$1\"')
    $encoded = [regex]::Replace($encoded, '(\\+)$', '$1$1')
    return '"' + $encoded + '"'
}

function Get-KritaFileSha256([string]$FilePath) {
    # Nested npm -> PowerShell launches can inherit a PSModulePath from another
    # PowerShell edition. Stream directly through .NET instead of Get-FileHash.
    $stream = [System.IO.File]::OpenRead($FilePath)
    $algorithm = [System.Security.Cryptography.SHA256]::Create()
    try {
        return [System.BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
    }
    finally { $algorithm.Dispose(); $stream.Dispose() }
}

function Set-KritaProcessEnvironment([System.Diagnostics.ProcessStartInfo]$StartInfo) {
    # Krita bundles its own Qt plugins. Ignore external Qt overrides for this child.
    # This official Windows build crashes with the offscreen platform.
    $StartInfo.EnvironmentVariables['QT_QPA_PLATFORM'] = 'windows'
    $StartInfo.EnvironmentVariables.Remove('QT_PLUGIN_PATH')
    $StartInfo.EnvironmentVariables.Remove('QT_QPA_PLATFORM_PLUGIN_PATH')
    $roamingProfile = Join-Path $manifest.profileDirectory 'Roaming'
    $localProfile = Join-Path $manifest.profileDirectory 'Local'
    [System.IO.Directory]::CreateDirectory($roamingProfile) | Out-Null
    [System.IO.Directory]::CreateDirectory($localProfile) | Out-Null
    $StartInfo.EnvironmentVariables['APPDATA'] = $roamingProfile
    $StartInfo.EnvironmentVariables['LOCALAPPDATA'] = $localProfile
}

function Invoke-KritaCli([string[]]$KritaArguments) {
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $ExePath
    $startInfo.Arguments = ($KritaArguments | ForEach-Object { ConvertTo-WindowsArgument $_ }) -join ' '
    $startInfo.WorkingDirectory = $projectRoot
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    # Native Windows Qt is required by this official build; offscreen crashes.
    # CLI export is batch mode and the subprocess starts hidden.
    Set-KritaProcessEnvironment $startInfo
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $startInfo
    try {
        if (-not $process.Start()) { throw 'Krita process failed to start.' }
        $stdoutTask = $process.StandardOutput.ReadToEndAsync()
        $stderrTask = $process.StandardError.ReadToEndAsync()
        if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
            $process.Kill()
            $process.WaitForExit()
            throw ('Krita exceeded timeout: ' + $TimeoutSeconds + ' seconds.')
        }
        $stdout = $stdoutTask.GetAwaiter().GetResult()
        $stderr = $stderrTask.GetAwaiter().GetResult()
        $exitCode = $process.ExitCode
        if ($exitCode -ne 0) {
            throw ('Krita failed (' + $exitCode + '): ' + $stdout + $stderr)
        }
        return [pscustomobject]@{ ExitCode = $exitCode; Stdout = $stdout.Trim(); Stderr = $stderr.Trim() }
    }
    finally { $process.Dispose() }
}

function Export-KritaFile([string]$SourceFile, [string]$DestinationFile) {
    if (-not (Test-Path -LiteralPath $SourceFile -PathType Leaf)) { throw 'Input file does not exist.' }
    $sourceFullPath = (Resolve-Path -LiteralPath $SourceFile).Path
    $destinationFullPath = [System.IO.Path]::GetFullPath($DestinationFile)
    if (Test-Path -LiteralPath $destinationFullPath) { throw 'Output already exists; choose a new output filename.' }
    [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($destinationFullPath)) | Out-Null
    $resourceDirectory = Join-Path $manifest.profileDirectory 'Resources'
    [System.IO.Directory]::CreateDirectory($resourceDirectory) | Out-Null
    $result = Invoke-KritaCli @('--nosplash', '--resource-location', $resourceDirectory, $sourceFullPath, '--export', '--export-filename', $destinationFullPath)
    if (-not (Test-Path -LiteralPath $destinationFullPath -PathType Leaf)) { throw ('Krita did not create output: ' + $result.Stderr) }
    if ((Get-Item -LiteralPath $destinationFullPath).Length -eq 0) { throw 'Krita exported an empty file.' }
    return [pscustomobject]@{ Source = $sourceFullPath; Output = $destinationFullPath; ExitCode = $result.ExitCode; Diagnostics = $result.Stderr }
}

if ($Mode -eq 'Open') {
    if (-not $InputFile) { $InputFile = Join-Path $PSScriptRoot 'test-rune.svg' }
    if (-not (Test-Path -LiteralPath $InputFile -PathType Leaf)) { throw 'Input file does not exist.' }
    $inputFullPath = (Resolve-Path -LiteralPath $InputFile).Path
    # Open runs only when the user invokes the editor action; this validation never calls it.
    # Environment is scoped to the spawned process, preserving the caller and global settings.
    $editorInfo = New-Object System.Diagnostics.ProcessStartInfo
    $editorInfo.FileName = $ExePath
    $resourceDirectory = Join-Path $manifest.profileDirectory 'Resources'
    [System.IO.Directory]::CreateDirectory($resourceDirectory) | Out-Null
    $editorInfo.Arguments = '--nosplash --resource-location ' + (ConvertTo-WindowsArgument $resourceDirectory) + ' ' + (ConvertTo-WindowsArgument $inputFullPath)
    $editorInfo.UseShellExecute = $false
    Set-KritaProcessEnvironment $editorInfo
    $editor = [System.Diagnostics.Process]::Start($editorInfo)
    $editor.Dispose()
    Write-Output ('Opened in Krita: ' + $inputFullPath)
    exit 0
}

if ($Mode -eq 'Export') {
    if (-not $InputFile -or -not $OutputFile) { throw 'Export requires -InputFile and -OutputFile.' }
    Export-KritaFile $InputFile $OutputFile | ConvertTo-Json -Depth 4
    exit 0
}

$versionResult = Invoke-KritaCli @('--version')
if ($versionResult.Stdout -notmatch '5\.3\.4') {
    throw ('Unexpected Krita version: ' + $versionResult.Stdout + $versionResult.Stderr)
}
$runDirectory = Join-Path $projectRoot ('output\creative-tools\krita\' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
[System.IO.Directory]::CreateDirectory($runDirectory) | Out-Null
$exportedPng = Join-Path $runDirectory 'test-rune.png'
$exportResult = Export-KritaFile (Join-Path $PSScriptRoot 'test-rune.svg') $exportedPng
Add-Type -AssemblyName System.Drawing
$bitmap = New-Object System.Drawing.Bitmap($exportedPng)
try {
    if ($bitmap.Width -ne 256 -or $bitmap.Height -ne 256) { throw 'Export dimensions do not match the 256x256 fixture.' }
    $background = $bitmap.GetPixel(0, 0)
    $stone = $bitmap.GetPixel(24, 128)
    $rune = $bitmap.GetPixel(128, 128)
    if ($background.R -ne 40 -or $background.G -ne 52 -or $background.B -ne 60) { throw 'Unexpected background pixel.' }
    if ($stone.R -ne 89 -or $stone.G -ne 100 -or $stone.B -ne 104) { throw 'Unexpected stone pixel.' }
    if ($rune.R -ne 228 -or $rune.G -ne 214 -or $rune.B -ne 174) { throw 'Unexpected center rune pixel.' }
    $verification = [ordered]@{
        software = 'Krita'; version = $versionResult.Stdout; executable = $ExePath
        integration = 'CLI import/export + file bridge; no MCP'
        resourceDirectory = (Join-Path $manifest.profileDirectory 'Resources')
        profileNote = 'Explicit resources on E; Windows known-folder configuration/log paths may remain in the Windows user profile.'
        validation = 'passed'; width = $bitmap.Width; height = $bitmap.Height
        source = $exportResult.Source; output = $exportedPng
        outputBytes = (Get-Item -LiteralPath $exportedPng).Length
        outputSHA256 = Get-KritaFileSha256 $exportedPng
        pixelBackground = @( $background.R, $background.G, $background.B, $background.A )
        pixelStone = @( $stone.R, $stone.G, $stone.B, $stone.A )
        pixelRune = @( $rune.R, $rune.G, $rune.B, $rune.A )
        cliExitCode = $exportResult.ExitCode; validatedAt = (Get-Date).ToString('o')
    }
    $json = $verification | ConvertTo-Json -Depth 5
    [System.IO.File]::WriteAllText((Join-Path $runDirectory 'validation.json'), $json, (New-Object System.Text.UTF8Encoding($false)))
    Write-Output $json
}
finally { $bitmap.Dispose() }
