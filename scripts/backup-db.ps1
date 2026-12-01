param(
    [string]$DbPath = "$PSScriptRoot\..\backend\data\toll_plaza.db",
    [string]$BackupDir = "$PSScriptRoot\..\backups"
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $DbPath)) {
    Write-Error "SQLite database not found at $DbPath"
    exit 1
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Error "Node.js 22+ is required in PATH to run consistent VACUUM INTO backup."
    exit 1
}

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$dest = [System.IO.Path]::GetFullPath((Join-Path $BackupDir "toll_plaza_$stamp.db"))
$srcFull = [System.IO.Path]::GetFullPath($DbPath)

# Use SQLite VACUUM INTO so WAL/SHM uncommitted frames are flushed consistently into a standalone .db
$nodeScript = @"
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(process.argv[1]);
const target = process.argv[2].replace(/'/g, "''");
db.exec("VACUUM INTO '" + target + "'");
db.close();
"@

& $nodeCmd.Source -e $nodeScript $srcFull $dest
if ($LASTEXITCODE -ne 0) {
    Write-Error "Database backup failed."
    exit $LASTEXITCODE
}

Write-Host "Consistent SQLite backup created at: $dest" -ForegroundColor Green
