param([ValidateSet('Build', 'Validate', 'Open')][string]$Mode = 'Build', [string]$Executable = $env:BLENDER_EXE)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'tools\blender\run-blender.ps1') -Mode $Mode -Executable $Executable
