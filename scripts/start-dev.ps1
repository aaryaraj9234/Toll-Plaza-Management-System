$ErrorActionPreference = "Stop"
$env:Path = "C:\Users\aarya\AppData\Local\Programs\nodejs;" + $env:Path

Write-Host "Starting Toll Plaza Management System (Backend + Frontend)..." -ForegroundColor Cyan

$root = Split-Path -Parent $PSScriptRoot
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:Path = 'C:\Users\aarya\AppData\Local\Programs\nodejs;' + `$env:Path; Set-Location '$root\backend'; npm.cmd run dev"
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:Path = 'C:\Users\aarya\AppData\Local\Programs\nodejs;' + `$env:Path; Set-Location '$root\frontend'; npm.cmd run dev"

Write-Host "Backend: http://127.0.0.1:5000/api/health" -ForegroundColor Green
Write-Host "Frontend: http://localhost:5173" -ForegroundColor Green
