#!/usr/bin/env pwsh
# scripts/init.ps1 - one-time setup for a fresh clone: a JWT signing key in user secrets, and PostgreSQL.
# The API creates the tables and the demo data on its first start. Safe to run again: what is there stays.

[Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSAvoidUsingWriteHost', '', Justification = 'Interactive console script: colored status output.')]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')

Write-Host "=== Recall - first-time setup ===" -ForegroundColor Cyan
Assert-DotnetSdk
Write-Host ".NET SDK: $(dotnet --version) ($env:DOTNET_ROOT)" -ForegroundColor DarkGray

if (Test-JwtSecret) {
    Write-Host "Signing key already in user secrets - kept." -ForegroundColor DarkGray
} else {
    $key = New-Object byte[] 64   # 512 bits, as in production
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($key)   # works in Windows PowerShell 5.1 too
    dotnet user-secrets set "Jwt:Secret" ([Convert]::ToBase64String($key)) --project $ApiDir | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Storing Jwt:Secret in user secrets failed (exit $LASTEXITCODE)." }
    Write-Host "Signing key made and stored in user secrets." -ForegroundColor Green
}

if (-not (Start-Database)) { exit 1 }
Write-Host "Setup complete. Start the API and the web app with ./index.ps1" -ForegroundColor Cyan
