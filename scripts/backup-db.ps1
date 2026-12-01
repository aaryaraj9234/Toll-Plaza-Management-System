param(
    [string]$DbPath = "$PSScriptRoot\..\backend\data\toll_plaza.db",
    [string]$BackupDir = "$PSScriptRoot\..\backups"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $DbPath)) {
    Write-Error "SQLite database not found at $DbPath"
    exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dest = Join-Path $BackupDir "toll_plaza_$stamp.db"
Copy-Item -Path $DbPath -Destination $dest -Force
Write-Host "Backup created at: $dest" -ForegroundColor Green
