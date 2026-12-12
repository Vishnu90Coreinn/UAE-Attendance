<#
.SYNOPSIS
  Copies the uploaded receipt and finance documents to a backup folder. Run it daily from Task Scheduler, after the SQL backup.

.DESCRIPTION
  The app keeps every uploaded file (expense receipts, bill attachments, vouchers) in one folder, Finance__ReceiptsPath.
  Each file has a random name and is never changed once saved, so a plain incremental copy is a complete backup: only new
  files are copied, and a file deleted in the app stays in the backup (nothing is purged).

  Run it AFTER the database backup. Every file the database refers to was written before its row, so a file copy taken
  later holds every file the database backup mentions.

  After the copy it checks that every file in the source is in the backup, and fails (exit code 1) if one is missing.
  Copy the backup folder off the server as well (another disk, a NAS or cloud storage); one disk is not a backup.

.EXAMPLE
  .\scripts\backup-receipts.ps1 -Source D:\HrPayrollData\receipts -Destination E:\Backups\receipts
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Source,
  [Parameter(Mandatory)][string]$Destination,
  [string]$LogFolder = (Join-Path (Split-Path $Destination -Parent) 'receipt-backup-logs'),
  [int]$KeepLogDays = 60
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Source -PathType Container)) { throw "Source folder '$Source' does not exist." }
New-Item -ItemType Directory -Force -Path $Destination, $LogFolder | Out-Null

$log = Join-Path $LogFolder ("receipts-{0:yyyyMMdd-HHmmss}.log" -f (Get-Date))

# /E subfolders, /XO never overwrite a newer file, /COPY:DAT data+attributes+times, /R /W retry a file that is locked.
# No /MIR and no /PURGE on purpose: a file removed in the app stays in the backup.
robocopy $Source $Destination /E /XO /COPY:DAT /R:3 /W:5 /NP /NFL /NDL /LOG:$log | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with code $LASTEXITCODE. See $log" }

# Every source file must be in the backup with the same size.
$missing = 0
Get-ChildItem -LiteralPath $Source -File -Recurse | ForEach-Object {
  $relative = $_.FullName.Substring($Source.TrimEnd('\').Length).TrimStart('\')
  $copy = Join-Path $Destination $relative
  if (-not (Test-Path -LiteralPath $copy) -or (Get-Item -LiteralPath $copy).Length -ne $_.Length) { $missing++; Add-Content $log "MISSING OR DIFFERENT: $relative" }
}
if ($missing -gt 0) { throw "$missing file(s) are not in the backup. See $log" }

$count = (Get-ChildItem -LiteralPath $Destination -File -Recurse | Measure-Object).Count
Add-Content $log "OK. $count file(s) in the backup."
Write-Host "Receipts backed up: $count file(s) in $Destination"

Get-ChildItem $LogFolder -Filter 'receipts-*.log' | Where-Object LastWriteTime -lt (Get-Date).AddDays(-$KeepLogDays) | Remove-Item -Force

exit 0   # robocopy codes below 8 mean success; do not let them reach Task Scheduler as a failure
