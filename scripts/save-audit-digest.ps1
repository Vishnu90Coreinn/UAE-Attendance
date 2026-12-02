<#
.SYNOPSIS
Saves the database's ledger digest, which is what proves later that the audit log was not rewritten.
.DESCRIPTION
Run it daily with Task Scheduler and send the folder off the server with the backups: a digest kept only on this server
can be replaced by whoever replaces the log. To check the log against the saved digests, see docs/DEPLOY.md.
.EXAMPLE
.\save-audit-digest.ps1 -Folder D:\Backups\AuditDigests
#>
param(
    [Parameter(Mandatory)] [string] $Folder,
    [string] $Server = '.\SQLEXPRESS',
    [string] $Database = 'HrPayroll'
)
$ErrorActionPreference = 'Stop'

New-Item -ItemType Directory -Force $Folder | Out-Null

$connection = New-Object System.Data.SqlClient.SqlConnection "Server=$Server;Database=$Database;Integrated Security=true;TrustServerCertificate=True"
$connection.Open()
try {
    $command = $connection.CreateCommand()
    $command.CommandText = 'EXEC sys.sp_generate_database_ledger_digest;'
    $digest = [string] $command.ExecuteScalar()
}
finally {
    $connection.Dispose()
}

if (-not $digest) { throw 'SQL Server returned no digest.' }

$file = Join-Path $Folder ("digest-{0}-{1:yyyyMMdd-HHmmss}.json" -f $Database, (Get-Date).ToUniversalTime())
[System.IO.File]::WriteAllText($file, $digest)
Write-Output "Saved $file"
