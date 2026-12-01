$ErrorActionPreference = "Stop"

$npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npmCmd) {
    Write-Error "Node.js / npm.cmd not found in PATH. Please install Node.js 22 LTS and ensure it is on PATH."
    exit 1
}

Write-Host "Starting Toll Plaza Management System Web Application (Backend + Vite Frontend)..." -ForegroundColor Cyan

$root = Split-Path -Parent $PSScriptRoot
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; npm.cmd run dev"
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm.cmd run dev"

Write-Host "Backend API & WebSocket: http://127.0.0.1:5000/api/health" -ForegroundColor Green
Write-Host "Web App (Open in Browser): http://localhost:5173" -ForegroundColor Green
