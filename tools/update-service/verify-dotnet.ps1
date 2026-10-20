param(
    [Parameter(Mandatory=$true)][string]$EnvelopePath,
    [Parameter(Mandatory=$true)][string]$TrustPath,
    [Parameter(Mandatory=$true)][string]$LauncherPath,
    [Parameter(Mandatory=$true)][string]$ProofPath,
    [switch]$ExpectRejection
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Web
Add-Type -AssemblyName System.Web.Extensions
$null=[Reflection.Assembly]::LoadFrom([IO.Path]::GetFullPath($LauncherPath))
$Serializer=New-Object System.Web.Script.Serialization.JavaScriptSerializer
$Serializer.MaxJsonLength=4194304
$Trust=$Serializer.Deserialize([IO.File]::ReadAllText($TrustPath),[NoctisLauncher.UpdateTrust])
if ($ExpectRejection) {
    $Rejected=$false
    try { $null=[NoctisLauncher.UpdatePolicy]::Verify([IO.File]::ReadAllText($EnvelopePath),$Trust,$true) }
    catch { $Rejected=$true; $RejectReason=$_.Exception.GetBaseException().Message }
    if (!$Rejected) { throw 'Expected .NET verification rejection, but envelope was accepted.' }
    $Result=[ordered]@{success=$true;rejected=$true;reason=$RejectReason;scope='Actual .NET negative signature/contract check; no download/install/registry writes';executable=[IO.Path]::GetFullPath($LauncherPath)}
} else {
    $Verified=[NoctisLauncher.UpdatePolicy]::Verify([IO.File]::ReadAllText($EnvelopePath),$Trust,$true)
    $Result=[ordered]@{success=$true;scope='Actual .NET launcher UpdatePolicy.Verify; no download/install/registry writes';gameVersion=$Verified.Document.game.version;launcherVersion=$Verified.Document.launcher.version;minimumLauncher=$Verified.Document.game.minimumLauncher;inventorySHA=$Verified.Document.game.inventorySHA;sequence=$Verified.Document.sequence;issuedAt=$Verified.Document.issuedAt;expiresAt=$Verified.Document.expiresAt;inventoryFiles=$Verified.Files.files.Count;fullParts=$Verified.Document.game.release.parts.Count;deltaParts=$Verified.Document.game.delta.release.parts.Count;changedFiles=$Verified.Document.game.delta.files.files.Count;executable=[IO.Path]::GetFullPath($LauncherPath)}
}
$Result|ConvertTo-Json -Depth 5|Set-Content -LiteralPath $ProofPath -Encoding UTF8
$Result|ConvertTo-Json -Depth 5 -Compress
