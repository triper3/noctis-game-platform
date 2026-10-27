param([Parameter(Mandatory=$true)][string]$ProjectId)
$ErrorActionPreference='Stop'
$taskReport='E:\UnrealProjects\ForestLetters\Saved\Reports\Delivery10'
$taskPlan=Get-Content -Raw -LiteralPath (Join-Path $taskReport 'legacy-volumes-plan.json')|ConvertFrom-Json
$taskEntry=@($taskPlan.entries|Where-Object {$_.project_id -ceq $ProjectId})
if($taskEntry.Count -ne 1){throw 'Selected legacy volume required'}
$taskRoot=[IO.Path]::GetFullPath($taskEntry[0].sourceRoot).TrimEnd('\')
$taskSource=[IO.Path]::GetFullPath((Join-Path $taskRoot 'dist'))
if(!$taskSource.StartsWith($taskRoot+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Source boundary rejected'}
$taskBatchInfo=Join-Path $taskReport 'retirement-collection-batch.json'
if(Test-Path -LiteralPath $taskBatchInfo){$taskBatch=(Get-Content -Raw -LiteralPath $taskBatchInfo|ConvertFrom-Json).batch}
else{$taskBatch=Join-Path 'E:\CleanupReady' ('2026-10-28-forest-volume-retirement-'+[guid]::NewGuid().ToString('N').Substring(0,8));if(Test-Path -LiteralPath $taskBatch){throw 'Batch exists'};New-Item -ItemType Directory -Path $taskBatch|Out-Null;@{batch=$taskBatch;freedBytes=0}|ConvertTo-Json|Set-Content -LiteralPath $taskBatchInfo -Encoding UTF8}
$taskDestination=[IO.Path]::GetFullPath((Join-Path $taskBatch $taskEntry[0].id))
if(!$taskDestination.StartsWith([IO.Path]::GetFullPath($taskBatch).TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase) -or (Test-Path -LiteralPath $taskDestination)){throw 'Fresh checked destination required'}
$taskRows=@();[long]$taskBytes=0
if(Test-Path -LiteralPath $taskSource){
 $taskAncestor=Get-Item -LiteralPath $taskSource -Force
 while($taskAncestor){if($taskAncestor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse source ancestor'};$taskAncestor=$taskAncestor.Parent}
 foreach($f in Get-ChildItem -LiteralPath $taskSource -File -Force -Recurse){if($f.Attributes -band [IO.FileAttributes]::ReparsePoint -or $f.Name -match '\.(sav|save|blend|uasset|uproject|fbx)$'){throw 'Source/save retained'};$taskRows+=,[ordered]@{relative=$f.FullName.Substring($taskSource.Length+1);bytes=[long]$f.Length;sha256=(Get-FileHash -LiteralPath $f.FullName).Hash.ToLowerInvariant()};$taskBytes+=$f.Length}
 $taskAncestor=Get-Item -LiteralPath $taskBatch -Force
 while($taskAncestor){if($taskAncestor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse target ancestor'};$taskAncestor=$taskAncestor.Parent}
 Move-Item -LiteralPath $taskSource -Destination $taskDestination
 foreach($r in $taskRows){$p=Join-Path $taskDestination $r.relative;if((Get-Item -LiteralPath $p).Length -ne $r.bytes -or (Get-FileHash -LiteralPath $p).Hash.ToLowerInvariant() -ne $r.sha256){throw 'Move verification failed'}}
 if(Test-Path -LiteralPath $taskSource){throw 'Original generated dist remains'}
}
$taskProof=[ordered]@{volume=$taskEntry[0].id;source=$taskSource;destination=$taskDestination;files=$taskRows;count=$taskRows.Count;bytes=$taskBytes;freedBytes=0;reason='Superseded generated legacy download Site dist; fixed Git history, source and new verified GitHub latest release remain';verified=$true}
$taskProof|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $taskBatch ('audit-'+$taskEntry[0].id+'.json')) -Encoding UTF8
$taskProof|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $taskReport ('retirement-collection-'+$taskEntry[0].id+'.json')) -Encoding UTF8
[ordered]@{volume=$taskEntry[0].id;files=$taskRows.Count;bytes=$taskBytes;freedBytes=0}|ConvertTo-Json -Compress
