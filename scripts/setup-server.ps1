<#
.SYNOPSIS
  One-time setup of a fresh Windows Server 2022 to host HR Payroll: IIS, app pool, site, machine settings and the
  SQL Server Express login. IIS terminates HTTPS itself (no load balancer). Run in an elevated PowerShell on the server.

.DESCRIPTION
  Install these first (the script checks for them and stops if missing):
    1. SQL Server 2022 Express, instance SQLEXP, plus the sqlcmd command line utilities
    2. .NET 10 Hosting Bundle (install AFTER IIS; this script installs IIS, so run once, install the bundle,
       open a NEW elevated PowerShell, run again)

  The app connects with Windows authentication as its app pool identity, so there is no SQL password to store.
  The Jwt key is generated on the first run and kept on re-runs. The first admin password is generated on the first
  run only and printed once. Safe to re-run (for example to add the host name later).

.EXAMPLE
  # No domain yet (test over http://<server IP>/):
  ./setup-server.ps1 -ReleasePath D:\release
  # Domain decided (re-run):
  ./setup-server.ps1 -HostName attendance.example.com
#>
param(
  [string]$HostName,                          # optional until a domain is chosen; re-run with it later
  [int]$Port = 80,                            # http port of the site (e.g. 8021); HTTPS via win-acme needs 80 reachable
  [string]$SitePath = 'C:\inetpub\hr-payroll',
  [string]$ReleasePath,                       # optional: a release folder (from publish-iis.ps1) to copy into the site
  [string]$PoolName = 'hr-payroll',
  [string]$SqlInstance = 'localhost\SQLEXP',
  [string]$Database = 'HrPayroll'
)

$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $identity.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run this in an elevated PowerShell.' }

function New-Secret([int]$bytes) { [Convert]::ToBase64String((1..$bytes | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]]) }

# 1. IIS features ------------------------------------------------------------------------------------------------
Write-Host '1/7 Installing IIS features' -ForegroundColor Cyan
Install-WindowsFeature Web-Server, Web-Mgmt-Console, Web-Http-Logging, Web-Stat-Compression, Web-Filtering, Web-Request-Monitor | Out-Null

# Check the install folder and the IIS module directly (a PowerShell window opened before the install has a stale PATH).
$aspnetRuntime = Get-ChildItem 'C:\Program Files\dotnet\shared\Microsoft.AspNetCore.App' -Directory -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -like '10.*' }
Import-Module WebAdministration -ErrorAction SilentlyContinue
$aspnetModule = (Test-Path "$env:windir\System32\inetsrv\aspnetcorev2.dll") -or
  (Test-Path "$env:ProgramFiles\IIS\Asp.Net Core Module\V2\aspnetcorev2.dll") -or
  [bool](Get-WebGlobalModule -ErrorAction SilentlyContinue | Where-Object Name -like 'AspNetCoreModule*')
if (-not $aspnetRuntime -or -not $aspnetModule) {
  throw ("The .NET 10 Hosting Bundle is not fully installed (ASP.NET Core 10 runtime found: $([bool]$aspnetRuntime); IIS module found: $aspnetModule). " +
    'Install the Hosting Bundle (not just the SDK/runtime), run "iisreset", then run this script again. If you installed it BEFORE IIS, repair/re-run the bundle installer.')
}
# sqlcmd may also be missing from an old PATH: refresh this session's PATH from the machine settings.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not (Get-Command sqlcmd -ErrorAction SilentlyContinue)) {
  throw 'sqlcmd not found. Install SQL Server 2022 Express (and the sqlcmd tools), then run this script again.'
}

# 2. Site folder ---------------------------------------------------------------------------------------------------
Write-Host '2/7 Preparing the site folder' -ForegroundColor Cyan
New-Item -ItemType Directory -Force $SitePath, (Join-Path $SitePath 'logs') | Out-Null
if ($ReleasePath) {
  $ReleasePath = (Resolve-Path $ReleasePath).Path
  if (-not (Test-Path (Join-Path $ReleasePath 'web.config'))) { throw "$ReleasePath is not a release folder (no web.config)." }
  robocopy $ReleasePath $SitePath /E /XD logs /R:3 /W:5 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed (exit code $LASTEXITCODE)" }
}

# 3. App pool and site ---------------------------------------------------------------------------------------------
Write-Host '3/7 Creating the app pool and site' -ForegroundColor Cyan
Import-Module WebAdministration
if (-not (Test-Path "IIS:\AppPools\$PoolName")) { New-WebAppPool $PoolName | Out-Null }
Set-ItemProperty "IIS:\AppPools\$PoolName" managedRuntimeVersion ''                   # No Managed Code
Set-ItemProperty "IIS:\AppPools\$PoolName" processModel.identityType ApplicationPoolIdentity
Set-ItemProperty "IIS:\AppPools\$PoolName" processModel.idleTimeout ([TimeSpan]::Zero)   # never idle out
Set-ItemProperty "IIS:\AppPools\$PoolName" startMode AlwaysRunning

# A fresh IIS locks these sections, and the app's web.config sets them (removes WebDAV, adds the ASP.NET Core handler).
$appcmd = "$env:windir\System32\inetsrv\appcmd.exe"
& $appcmd unlock config -section:system.webServer/modules  -commit:apphost | Out-Null
& $appcmd unlock config -section:system.webServer/handlers -commit:apphost | Out-Null

Get-Website -Name 'Default Web Site' -ErrorAction SilentlyContinue | Stop-Website -ErrorAction SilentlyContinue   # frees port 80
if (-not (Get-Website -Name $PoolName -ErrorAction SilentlyContinue)) {
  New-Website -Name $PoolName -PhysicalPath $SitePath -ApplicationPool $PoolName -HostHeader $HostName -Port $Port | Out-Null
} else {
  # Re-run with a host name: replace the plain http binding (leaves any https binding win-acme added).
  Get-WebBinding -Name $PoolName -Protocol http | Remove-WebBinding
  New-WebBinding -Name $PoolName -Protocol http -Port $Port -HostHeader $HostName
}
Set-ItemProperty "IIS:\Sites\$PoolName" applicationDefaults.preloadEnabled $true

# Pool identity may write logs, and read the site.
$acl = Get-Acl (Join-Path $SitePath 'logs')
$rule = New-Object Security.AccessControl.FileSystemAccessRule("IIS AppPool\$PoolName", 'Modify', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
$acl.AddAccessRule($rule); Set-Acl (Join-Path $SitePath 'logs') $acl

# 4. SQL Server: database + Windows login for the pool identity ---------------------------------------------------
Write-Host '4/7 Granting the app pool access to SQL Server' -ForegroundColor Cyan
$login = "IIS APPPOOL\$PoolName"
$sql = @"
IF DB_ID(N'$Database') IS NULL CREATE DATABASE [$Database];
IF SUSER_ID(N'$login') IS NULL CREATE LOGIN [$login] FROM WINDOWS;
USE [$Database];
IF USER_ID(N'$login') IS NULL CREATE USER [$login] FOR LOGIN [$login];
ALTER ROLE db_owner ADD MEMBER [$login];   -- needed so MigrateOnStartup can change the schema
"@
sqlcmd -S $SqlInstance -E -C -b -Q $sql    # -C: trust the local self-signed certificate (sqlcmd 18 encrypts by default)
if ($LASTEXITCODE -ne 0) { throw 'sqlcmd failed. If you restored a backup the database already exists; check the instance name (-SqlInstance).' }

# 5. Machine settings (never in a file in the site folder) --------------------------------------------------------
Write-Host '5/7 Writing machine settings' -ForegroundColor Cyan
$firstRun = -not [Environment]::GetEnvironmentVariable('Jwt__Key', 'Machine')   # a re-run keeps the key and skips the seed admin
$settings = @{
  ASPNETCORE_ENVIRONMENT       = 'Production'
  ConnectionStrings__Default   = "Server=$SqlInstance;Database=$Database;Integrated Security=True;Encrypt=True;TrustServerCertificate=True"
  Hosting__BehindProxy         = 'false'          # no load balancer: do NOT trust X-Forwarded-* headers
  AllowedHosts                 = $(if ($HostName) { $HostName } else { '*' })   # '*' until a host name is chosen
}
if ($firstRun) {
  $adminPassword = (New-Secret 18).Replace('+', 'x').Replace('/', 'y').Replace('=', '') + '#9'
  $settings.Jwt__Key             = New-Secret 48
  $settings.Seed__AdminUsername  = 'admin'
  $settings.Seed__AdminPassword  = $adminPassword
}
foreach ($k in $settings.Keys) { [Environment]::SetEnvironmentVariable($k, $settings[$k], 'Machine') }

# 6. Firewall: web only. SQL stays closed (the app uses localhost). -----------------------------------------------
Write-Host "6/7 Opening ports $Port and 443" -ForegroundColor Cyan
foreach ($p in ($Port, 443 | Select-Object -Unique)) {
  if (-not (Get-NetFirewallRule -DisplayName "HR Payroll $p" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "HR Payroll $p" -Direction Inbound -Protocol TCP -LocalPort $p -Action Allow | Out-Null
  }
}

Write-Host '7/7 Restarting IIS' -ForegroundColor Cyan
iisreset | Out-Null
Start-Sleep -Seconds 5

Write-Host ''
if ($firstRun) {
  Write-Host 'Done. First admin sign-in (shown once; only used if the database has no users yet):' -ForegroundColor Green
  Write-Host "  username: admin"
  Write-Host "  password: $adminPassword"
} else {
  Write-Host 'Done (re-run: existing Jwt key and seed settings left as they were).' -ForegroundColor Green
}
Write-Host ''
Write-Host 'Next:' -ForegroundColor Green
Write-Host "  1. Check http://localhost/api/health (needs the release in $SitePath; pass -ReleasePath or let the CI deploy copy it)."
if ($HostName) {
  Write-Host "  2. Point DNS for $HostName at this server, then get the HTTPS certificate with win-acme (wacs.exe)."
} else {
  Write-Host '  2. No host name yet: the site answers on http://<server IP>/ for testing only (no HTTPS, so the phone app will not install).'
  Write-Host '     When you pick a domain, re-run this script with -HostName <domain>, point DNS at the server, then run win-acme.'
}
Write-Host '  3. After you sign in and change the password, remove Seed__AdminUsername / Seed__AdminPassword:'
Write-Host '       [Environment]::SetEnvironmentVariable("Seed__AdminUsername",$null,"Machine"); [Environment]::SetEnvironmentVariable("Seed__AdminPassword",$null,"Machine"); iisreset'
