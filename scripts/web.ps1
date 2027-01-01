#!/usr/bin/env pwsh
# scripts/web.ps1 - run the web app with Vite in this console (Ctrl+C stops it). index.ps1 opens it in a tab.
# Installs its packages first when they are missing. The page asks this folder's API.

[Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSAvoidUsingWriteHost', '', Justification = 'Interactive console script: colored status output.')]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "The web app needs Node.js 22 or newer (npm was not found)." }

if (-not (Test-Path (Join-Path $WebDir 'node_modules'))) {
    Write-Host "Installing the web app's packages..." -ForegroundColor Yellow
    npm --prefix $WebDir ci --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed (exit $LASTEXITCODE)." }
}
Write-Host "=== Recall web app -> http://localhost:$WebPort ===" -ForegroundColor Cyan
npm --prefix $WebDir run dev
Write-Host "Web app exited with code $LASTEXITCODE" -ForegroundColor Yellow
