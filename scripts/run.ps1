#!/usr/bin/env pwsh
# scripts/run.ps1 - run the Recall API in this console (Ctrl+C stops it). index.ps1 opens it in a tab.
# -Watch: hot reload with dotnet watch. -NoBuild: start what was built last.
# Makes the signing key and starts PostgreSQL first when they are missing.

[Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSAvoidUsingWriteHost', '', Justification = 'Interactive console script: colored status output.')]
param([switch]$NoBuild, [switch]$Watch)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'common.ps1')
Assert-DotnetSdk

if (-not (Test-JwtSecret)) { & (Join-Path $PSScriptRoot 'init.ps1') }
if (-not (Start-Database)) { exit 1 }

# Otherwise dotnet run fails with "address already in use".
$owner = Get-PortOwner $ApiPort | Select-Object -First 1
if ($owner) {
    $what = if (Test-OwnProcess $owner $ApiDir) { 'an already running Recall API' } else { "'$($owner.ProcessName)'" }
    Write-Host "Port $ApiPort is held by $what (PID $($owner.Id)). Stop it, or restart with ./index.ps1 backend." -ForegroundColor Red
    exit 1
}

# The API's settings name the normal ports; a folder with its own says so here.
if ((Get-DbTarget).Local) { $env:ConnectionStrings__Default = "Host=localhost;Port=$DbPort;Database=recall;Username=recall;Password=recall" }
if (-not $env:Cors__AllowedOrigins__0) { $env:Cors__AllowedOrigins__0 = "http://localhost:$WebPort" }

# A study deck of your own (Recall.Api/SeedData/study-deck.json) is added at the start when there is one.
if (-not $env:Seed__StudyDeck) { $env:Seed__StudyDeck = 'true' }

Write-Host "=== Recall API -> http://localhost:$ApiPort/swagger ===" -ForegroundColor Cyan
$runArgs = @('run', '--project', $ApiDir, '--urls', "http://localhost:$ApiPort")
if ($NoBuild) { $runArgs += '--no-build' }
if ($Watch) { $runArgs = @('watch', '--project', $ApiDir, 'run', '--urls', "http://localhost:$ApiPort") }
dotnet @runArgs
Write-Host "API exited with code $LASTEXITCODE" -ForegroundColor Yellow
