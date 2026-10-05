param()
$ErrorActionPreference = 'Stop'
$taskProject = Split-Path -Parent $PSScriptRoot
$taskOutput = Join-Path $taskProject 'output\launcher-preview-20261005'
$taskBuild = Join-Path $taskOutput 'dist-review'
$taskNode = 'D:\nodejs\node.exe'
$taskVite = Join-Path $taskProject 'node_modules\vite\bin\vite.js'
$taskUrl = 'http://127.0.0.1:4178/#/games/forest-letters'
foreach ($taskFile in @($taskNode, $taskVite, (Join-Path $taskBuild 'index.html'))) {
    if (-not (Test-Path -LiteralPath $taskFile -PathType Leaf)) { throw "Local preview input missing: $taskFile" }
}
$taskListener = Get-NetTCPConnection -LocalPort 4178 -State Listen -ErrorAction SilentlyContinue
if ($taskListener) {
    $taskExisting = Get-CimInstance Win32_Process -Filter "ProcessId=$($taskListener[0].OwningProcess)"
    if (-not $taskExisting -or $taskExisting.ExecutablePath -ne $taskNode -or
        -not $taskExisting.CommandLine.Contains($taskVite) -or
        -not $taskExisting.CommandLine.Contains('launcher-preview-20261005/dist-review')) {
        throw 'Port 4178 belongs to another process. No process was stopped.'
    }
    [ordered]@{ url=$taskUrl; pid=$taskExisting.ProcessId; status='existing local preview'; published=$false } | ConvertTo-Json
    exit 0
}
$taskStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$taskLog = Join-Path $taskOutput ("preview-server-$taskStamp.txt")
$taskErrors = Join-Path $taskOutput ("preview-server-$taskStamp-errors.txt")
$taskArguments = '"' + $taskVite + '" preview --outDir output/launcher-preview-20261005/dist-review --host 127.0.0.1 --port 4178 --strictPort'
$taskServer = Start-Process -FilePath $taskNode -ArgumentList $taskArguments -WorkingDirectory $taskProject -WindowStyle Hidden -PassThru -RedirectStandardOutput $taskLog -RedirectStandardError $taskErrors
[ordered]@{ url=$taskUrl; pid=$taskServer.Id; status='started local preview'; output=$taskBuild; stdout=$taskLog; stderr=$taskErrors; published=$false } | ConvertTo-Json
