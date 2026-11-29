<#
.SYNOPSIS
  One-time setup of the TEST site (port 8022). Safe on the server that already runs production: it changes nothing
  machine-wide. Run in an elevated PowerShell on the server that will host the test site.

.DESCRIPTION
  Needs IIS, the .NET 10 Hosting Bundle, SQL Server and sqlcmd (a production server already has them; for a new
  server see docs/DEPLOY.md).
  Database: the test connection string is stored on the test app pool, so it wins over a machine variable or settings
  file that names production. It is taken from the pool (a re-run), else the test site's appsettings.Production.json,
  else you are asked for it (hidden input). Press Enter there to use a local SQL Server with Windows authentication.
  The script stops if it names the same database as production.
  Other settings are stored on the test app pool. They override machine variables and appsettings files, so the test
  site never uses production's signing key or seed administrator. Leave notification (Push) keys out of the test site.
  Receipts: expense receipt files go to -ReceiptsPath, by default App_Data\receipts in the test site folder. The script
  creates the folder, lets the test app pool modify it and stores it on the pool. A re-run keeps the stored folder unless
  you pass -ReceiptsPath; the earlier default, C:\HrPayrollData-test\receipts, is replaced only if it holds no files.
  Inside the test site only a folder under App_Data is accepted: a deploy deletes anything else (App_Data survives only
  with a deploy-iis.ps1 that excludes it). It also stops if the folder overlaps production's site or receipts folder.
  Deleting the test site folder deletes its receipts.
  An existing site with these names
  is reused. Safe to re-run: the key is kept.

.EXAMPLE
  ./scripts/setup-test-site.ps1
#>
param(
  [int]$Port = 8022,
  [string]$SitePath = 'C:\inetpub\hr-payroll-test',
  [string]$PoolName = 'hr-payroll-test',
  [string]$SqlInstance = 'localhost\SQLEXP',
  [string]$Database = 'HrPayrollTest',
  [string]$ProdSitePath = 'C:\inetpub\hr-payroll',
  [string]$ProdPoolName = 'hr-payroll',
  # Where the test site keeps expense receipts. Never production's folder.
  [string]$ReceiptsPath = (Join-Path $SitePath 'App_Data\receipts'),
  # Ignore the connection string already stored on the test pool and choose it again.
  [switch]$NewConnectionString,
  # Only when test and production use the same database NAME on two different SQL Servers.
  [switch]$AllowSameDatabaseName,
  # Account the GitHub runner service runs as; it must be able to write the site folder.
  [string]$RunnerAccount = 'NT AUTHORITY\NETWORK SERVICE'
)

$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $identity.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run this in an elevated PowerShell.' }
Import-Module WebAdministration

# Refuse to take over production.
if ($Database -eq 'HrPayroll') { throw 'HrPayroll is the production database. Use another name.' }
$taken = Get-Website | Where-Object {
  $_.Name -ne $PoolName -and (
    $_.physicalPath.TrimEnd('\') -eq $SitePath.TrimEnd('\') -or
    $_.applicationPool -eq $PoolName -or
    ($_.bindings.Collection.bindingInformation -match ":${Port}:"))
}
if ($taken) { throw "Port $Port, folder $SitePath or pool $PoolName is already used by site '$($taken.Name -join "', '")'." }

$apphost = 'MACHINE/WEBROOT/APPHOST'
function Get-PoolVariables([string]$Pool) {
  $values = [ordered]@{}
  Get-WebConfiguration -PSPath $apphost -Filter "system.applicationHost/applicationPools/add[@name='$Pool']/environmentVariables/add" |
    Where-Object { $_.name } | ForEach-Object { $values[$_.name] = $_.value }
  $values
}

function Get-FileSettings([string]$Folder) {
  $file = Join-Path $Folder 'appsettings.Production.json'
  if (-not (Test-Path $file)) { return $null }
  (Get-Content $file -Raw) -replace '(?m)^\s*//.*$', '' | ConvertFrom-Json
}

function Get-FileConnection([string]$Folder) {
  (Get-FileSettings $Folder).ConnectionStrings.Default
}

function Get-DatabaseName([string]$ConnectionString) {
  (New-Object System.Data.SqlClient.SqlConnectionStringBuilder $ConnectionString)['Initial Catalog']
}

# Test connection string. Nothing here prints it: it can hold a password.
$existing = Get-PoolVariables $PoolName
$connection = if (-not $NewConnectionString) { $existing['ConnectionStrings__Default'] }
if (-not $connection) { $connection = Get-FileConnection $SitePath }
if (-not $connection) {
  $secure = Read-Host 'Test database connection string (Enter = local SQL Server, Windows authentication)' -AsSecureString
  $connection = (New-Object Net.NetworkCredential('', $secure)).Password.Trim().Trim('"')
}
$localSql = -not $connection
if ($localSql) { $connection = "Server=$SqlInstance;Database=$Database;Integrated Security=True;Encrypt=True;TrustServerCertificate=True" }

# Production's database, from wherever production reads it.
$prodConnection = (Get-PoolVariables $ProdPoolName)['ConnectionStrings__Default']
if (-not $prodConnection) { $prodConnection = [Environment]::GetEnvironmentVariable('ConnectionStrings__Default', 'Machine') }
if (-not $prodConnection) { $prodConnection = Get-FileConnection $ProdSitePath }
$prodName = if ($prodConnection) { Get-DatabaseName $prodConnection } else { 'HrPayroll' }
if (-not $prodConnection) { Write-Warning "Production's connection string was not found; only checking against the name '$prodName'." }

$parsed = New-Object System.Data.SqlClient.SqlConnectionStringBuilder $connection
$name = $parsed['Initial Catalog']
Write-Host "Test database: '$name' on '$($parsed['Data Source'])'. Production database: '$prodName'."
if (-not $name) { throw 'The test connection string names no database.' }
if ($name -eq $prodName -and -not $AllowSameDatabaseName) {
  throw "Test and production both name '$name'. Nothing was changed. Re-run with -NewConnectionString and the test database."
}

# Test receipts folder: the one asked for, else the one already on the test pool, else the default.
$stored = $existing['Finance__ReceiptsPath']
if (-not $PSBoundParameters.ContainsKey('ReceiptsPath') -and $stored) {
  # The earlier default moves to the new one only when no saved receipt would be left behind.
  if ($stored.TrimEnd('\') -ne 'C:\HrPayrollData-test\receipts') {
    $ReceiptsPath = $stored
  } elseif ((Test-Path $stored) -and (Get-ChildItem $stored -Recurse -File -Force | Select-Object -First 1)) {
    Write-Warning "Keeping the receipts folder '$stored': it holds files. To move, copy them to '$ReceiptsPath' and re-run with -ReceiptsPath."
    $ReceiptsPath = $stored
  }
}
if ($ReceiptsPath -notmatch '^([A-Za-z]:\\|\\\\)') { throw "-ReceiptsPath must be a full path, not '$ReceiptsPath'." }

# Production's receipts folder, from wherever production reads it; unset means a folder under its site.
$prodReceipts = (Get-PoolVariables $ProdPoolName)['Finance__ReceiptsPath']
if (-not $prodReceipts) { $prodReceipts = [Environment]::GetEnvironmentVariable('Finance__ReceiptsPath', 'Machine') }
if (-not $prodReceipts) { $prodReceipts = (Get-FileSettings $ProdSitePath).Finance.ReceiptsPath }
if (-not $prodReceipts) { $prodReceipts = 'App_Data\receipts' }
$prodReceipts = [IO.Path]::Combine($ProdSitePath, $prodReceipts)

function Get-FolderKey([string]$Path) { [IO.Path]::GetFullPath($Path).TrimEnd('\') + '\' }
# The same folder, or one inside the other.
function Test-Overlap([string]$First, [string]$Second) {
  $a = Get-FolderKey $First
  $b = Get-FolderKey $Second
  $a.StartsWith($b, 'OrdinalIgnoreCase') -or $b.StartsWith($a, 'OrdinalIgnoreCase')
}
# The test site folder is allowed only below its App_Data, which a deploy leaves alone.
$appData = Get-FolderKey (Join-Path $SitePath 'App_Data')
$key = Get-FolderKey $ReceiptsPath
$others = @($ProdSitePath, $prodReceipts)
if (-not ($key.Length -gt $appData.Length -and $key.StartsWith($appData, 'OrdinalIgnoreCase'))) { $others += $SitePath }
foreach ($other in $others) {
  if (Test-Overlap $ReceiptsPath $other) {
    throw "Receipts folder '$ReceiptsPath' overlaps '$other'. Nothing was changed. Pass another folder with -ReceiptsPath."
  }
}
Write-Host "Test receipts folder: '$ReceiptsPath'. Production receipts folder: '$prodReceipts'."

function New-Secret([int]$bytes) { [Convert]::ToBase64String((1..$bytes | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]]) }

function Grant-Modify([string]$Path, [string]$Account) {
  $acl = Get-Acl $Path
  $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($Account, 'Modify', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  Set-Acl $Path $acl
}

Write-Host '1/5 Preparing the site and receipts folders' -ForegroundColor Cyan
$logs = Join-Path $SitePath 'logs'
New-Item -ItemType Directory -Force $SitePath, $logs, $ReceiptsPath | Out-Null

Write-Host '2/5 Creating the app pool and site' -ForegroundColor Cyan
if (-not (Test-Path "IIS:\AppPools\$PoolName")) { New-WebAppPool $PoolName | Out-Null }
Set-ItemProperty "IIS:\AppPools\$PoolName" managedRuntimeVersion ''
Set-ItemProperty "IIS:\AppPools\$PoolName" processModel.identityType ApplicationPoolIdentity
if (-not (Test-Path "IIS:\Sites\$PoolName")) {
  New-Website -Name $PoolName -PhysicalPath $SitePath -ApplicationPool $PoolName -Port $Port | Out-Null
}
Grant-Modify $logs "IIS AppPool\$PoolName"
Grant-Modify $ReceiptsPath "IIS AppPool\$PoolName"
Grant-Modify $SitePath $RunnerAccount

if (-not $localSql) {
  Write-Host '3/5 Checking the sign-in to the test database' -ForegroundColor Cyan
  $sqlTest = New-Object System.Data.SqlClient.SqlConnection $connection
  try { $sqlTest.Open() } finally { $sqlTest.Dispose() }
} else {
  Write-Host "3/5 Creating database $Database and granting the app pool access" -ForegroundColor Cyan
  $login = "IIS APPPOOL\$PoolName"
  $sql = @"
IF DB_ID(N'$Database') IS NULL CREATE DATABASE [$Database];
IF SUSER_ID(N'$login') IS NULL CREATE LOGIN [$login] FROM WINDOWS;
USE [$Database];
IF USER_ID(N'$login') IS NULL CREATE USER [$login] FOR LOGIN [$login];
ALTER ROLE db_owner ADD MEMBER [$login];
"@
  sqlcmd -S $SqlInstance -E -C -b -Q $sql
  if ($LASTEXITCODE -ne 0) { throw 'sqlcmd failed. Check the instance name (-SqlInstance).' }
}

Write-Host '4/5 Writing app pool settings' -ForegroundColor Cyan
$variables = "system.applicationHost/applicationPools/add[@name='$PoolName']/environmentVariables"
$existing = Get-PoolVariables $PoolName

# A re-run (even after a half-finished one) keeps what is already there and fills in only what is missing.
$jwtKey = $existing['Jwt__Key']
if (-not $jwtKey) { $jwtKey = New-Secret 48 }
$newSeed = -not $existing['Seed__AdminPassword']
$settings = [ordered]@{
  ASPNETCORE_ENVIRONMENT     = 'Production'
  ConnectionStrings__Default = $connection
  Database__MigrateOnStartup = 'true'
  Hosting__BehindProxy       = 'false'
  AllowedHosts               = '*'
  Jwt__Key                   = $jwtKey
  # On the test pool only: a machine variable would also move production's receipts.
  Finance__ReceiptsPath      = $ReceiptsPath
  # Always set, so production's seed values (machine variables or file) are never picked up.
  Seed__AdminUsername        = 'admin'
  Seed__AdminPassword        = $(if ($newSeed) { (New-Secret 18).Replace('+', 'x').Replace('/', 'y').Replace('=', '') + '#9' } else { $existing['Seed__AdminPassword'] })
}
# Keep any other variable already on the test pool.
foreach ($name in @($existing.Keys)) { if (-not $settings.Contains($name)) { $settings[$name] = $existing[$name] } }
if ($existing.Count) { Clear-WebConfiguration -PSPath $apphost -Filter "$variables/add" }
foreach ($name in $settings.Keys) {
  Add-WebConfigurationProperty -PSPath $apphost -Filter $variables -Name '.' -Value @{ name = $name; value = [string]$settings[$name] }
}

Write-Host "5/5 Opening port $Port" -ForegroundColor Cyan
if (-not (Get-NetFirewallRule -DisplayName "HR Payroll test $Port" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "HR Payroll test $Port" -Direction Inbound -Protocol TCP -LocalPort $Port -Action Allow | Out-Null
}
if ((Get-WebAppPoolState $PoolName).Value -eq 'Started') { Restart-WebAppPool $PoolName } else { Start-WebAppPool $PoolName }   # test pool only

Write-Host ''
Write-Host "Done. Test site: http://localhost:$Port/ (empty until the first deploy)." -ForegroundColor Green
# IIS cannot store an empty value, so notifications cannot be switched off from the pool.
$settingsFile = Join-Path $SitePath 'appsettings.Production.json'
if ([Environment]::GetEnvironmentVariable('Push__PrivateKey', 'Machine') -or
    ((Test-Path $settingsFile) -and (Select-String -Path $settingsFile -Pattern '"PrivateKey"' -Quiet))) {
  Write-Warning "Notification keys are set for the test site. Remove the Push section from $settingsFile so test data cannot notify real phones."
}
if ($newSeed) {
  Write-Host 'First sign-in (shown once; only used while the test database has no users):' -ForegroundColor Green
  Write-Host '  username: admin'
  Write-Host "  password: $($settings.Seed__AdminPassword)"
}
