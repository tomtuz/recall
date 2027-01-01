#!/usr/bin/env pwsh
# index.ps1 - Recall quick launcher (run from any directory: .\index.ps1 or pwsh -File index.ps1).
#
#   .\index.ps1            start (or restart) the API and the web app, each in a Windows Terminal tab
#   .\index.ps1 backend    the API and its database only
#   .\index.ps1 frontend   the web app only
#   .\index.ps1 watch      the API with hot reload in this console
#   .\index.ps1 setup      signing key + PostgreSQL only
#   .\index.ps1 stop       stop this checkout's API and web app
#   .\index.ps1 status     Docker / PostgreSQL / port report
#   .\index.ps1 test       Playwright API tests against the running API (starts one if needed)
#   .\index.ps1 spec       regenerate api-spec.json / api-spec.yaml
#
# The scripts/ folder holds the implementation. What this checkout already runs is stopped first;
# any other process on a port ends the launch instead of being touched.

[Diagnostics.CodeAnalysis.SuppressMessageAttribute('PSAvoidUsingWriteHost', '', Justification = 'Interactive launcher: colored console output is the UI.')]
param([Parameter(Position = 0)]
    [ValidateSet('start', 'combined', 'backend', 'frontend', 'watch', 'setup', 'stop', 'status', 'test', 'spec')]
    [string]$Action = 'start')

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'scripts\common.ps1')

function Wait-Port([int]$Port, [bool]$Up, [int]$Seconds) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        if ([bool](Get-PortOwner $Port) -eq $Up) { return $true }
        Start-Sleep -Milliseconds 500
    }
    $false
}

# The processes on a port, all of this checkout; throws when one is not.
function Get-OwnPortOwner([int]$Port, [string]$Dir) {
    foreach ($p in @(Get-PortOwner $Port)) {
        if (-not (Test-OwnProcess $p $Dir)) {
            throw "Port $Port is held by '$($p.ProcessName)' (PID $($p.Id)), which is not this checkout's - not touching it."
        }
        $p
    }
}

function Stop-Api {
    # Asked first: a stranger on the port ends this before anything is stopped.
    $owners = @(Get-OwnPortOwner $ApiPort $ApiDir)
    # A watcher whose app is down (crashed, or waiting for a fix) holds no port but would start the
    # app again on the next edit; it carries this checkout's Recall.Api path in its command line.
    $idle = @(Get-CimInstance Win32_Process -Filter "Name='dotnet.exe'" -ErrorAction SilentlyContinue | Where-Object {
            $_.CommandLine -match '\bwatch\b' -and
            $_.CommandLine.Replace('/', '\') -match ([regex]::Escape($ApiDir) + '(?=[\\" ]|$)')
        })
    foreach ($w in $idle) {
        Stop-Process -Id $w.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped a dotnet watch of this API (PID $($w.ProcessId))." -ForegroundColor Yellow
    }
    if (-not $owners) { if (-not $idle) { Write-Host "API not running (port $ApiPort free)." -ForegroundColor DarkGray }; return }
    foreach ($p in $owners) {
        # dotnet watch runs the app as watch -> dotnet-watch.dll -> dotnet run (DOTNET_WATCH=1) -> exe and
        # would restart it on the next edit: stop that whole dotnet chain, outermost first.
        $chain = @()
        $node = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.Id)" -ErrorAction SilentlyContinue
        while ($node -and $node.ParentProcessId) {
            $node = Get-CimInstance Win32_Process -Filter "ProcessId=$($node.ParentProcessId)" -ErrorAction SilentlyContinue
            if (-not $node -or $node.Name -ne 'dotnet.exe' -or $node.CommandLine -notmatch 'watch') { break }
            $chain = @($node) + $chain
        }
        foreach ($w in $chain) { Stop-Process -Id $w.ProcessId -Force -ErrorAction SilentlyContinue }
        if ($chain) { Write-Host "Stopped its dotnet watch (PID $($chain[0].ProcessId))." -ForegroundColor Yellow }
        Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped the running API (PID $($p.Id))." -ForegroundColor Yellow
    }
    if (-not (Wait-Port $ApiPort $false 10)) { throw "Port $ApiPort did not free up." }
}

function Stop-Web {
    $owners = @(Get-OwnPortOwner $WebPort $WebDir)
    if (-not $owners) { Write-Host "Web app not running (port $WebPort free)." -ForegroundColor DarkGray; return }
    foreach ($p in $owners) {
        Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped the running web app (PID $($p.Id))." -ForegroundColor Yellow
    }
    if (-not (Wait-Port $WebPort $false 10)) { throw "Port $WebPort did not free up." }
}

# The folder's name in the title tells the tabs of two checkouts apart.
function Open-Tab([string]$Name, [string]$Script, [int]$Port, [string]$Page) {
    $title = "$Name ($(Split-Path -Leaf $RepoRoot))"
    $file = Join-Path $RepoRoot "scripts\$Script"
    # pwsh -File keeps wt.exe from splitting the command on semicolons.
    if (Get-Command wt.exe -ErrorAction SilentlyContinue) {
        & wt.exe -w 0 new-tab --title $title --suppressApplicationTitle pwsh -NoProfile -NoExit -File $file
    } else {
        Start-Process pwsh -ArgumentList '-NoProfile', '-NoExit', '-File', "`"$file`""
    }
    Write-Host "Starting '$title' in a new terminal tab..." -ForegroundColor Cyan
    if (Wait-Port $Port $true 120) { Write-Host "$Name up -> http://localhost:$Port$Page" -ForegroundColor Green }
    else { Write-Warning "Port $Port did not open within 120 s - check the tab '$title'." }
}

function Start-Api { Stop-Api; Open-Tab 'Recall API' 'run.ps1' $ApiPort '/swagger' }
function Start-Web { Stop-Web; Open-Tab 'Recall web app' 'web.ps1' $WebPort '' }

function Show-Status {
    $db = Get-DbTarget
    $docker = if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { 'not installed' }
    else { docker info *> $null; if ($LASTEXITCODE -eq 0) { 'running' } else { 'stopped' } }
    $name = if ($docker -eq 'running') { Get-DbContainer $db.Port }
    $answers = if (Test-DbReachable $db.Host $db.Port) { 'reachable' } else { 'not reachable' }
    Write-Host "Docker engine  : $docker"
    Write-Host "PostgreSQL     : $answers at $($db.Host):$($db.Port)$(if ($name) { ", container $name" })"
    foreach ($one in @(@('API', $ApiPort, $ApiDir), @('Web app', $WebPort, $WebDir))) {
        $p = Get-PortOwner $one[1] | Select-Object -First 1
        $state = if (-not $p) { 'stopped' } elseif (Test-OwnProcess $p $one[2]) { "running (PID $($p.Id))" }
        else { "port held by another '$($p.ProcessName)' (PID $($p.Id))" }
        Write-Host ("{0,-8}:{1} : {2}" -f $one[0], $one[1], $state)
    }
}

function Invoke-Test {
    Push-Location (Join-Path $RepoRoot 'tests\api')
    try {
        if (-not (Test-Path 'node_modules')) {
            npm ci --ignore-scripts
            if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
        }
        # Uses this checkout's running API; otherwise Playwright starts and stops its own.
        $env:RECALL_REUSE_API = if (Get-OwnPortOwner $ApiPort $ApiDir) { '1' } else { $null }
        npm test
        $code = $LASTEXITCODE
        Write-Host "HTML report: npm run show-report (in tests/api)" -ForegroundColor DarkGray
        exit $code
    } finally {
        Pop-Location
    }
}

switch ($Action) {
    { $_ -in 'start', 'combined' } { Start-Api; Start-Web }
    'backend' { Start-Api }
    'frontend' { Start-Web }
    'watch' { Stop-Api; & (Join-Path $PSScriptRoot 'scripts\run.ps1') -Watch }
    'setup' { & (Join-Path $PSScriptRoot 'scripts\init.ps1') }
    'stop' { Stop-Web; Stop-Api }
    'status' { Show-Status }
    'test' { Invoke-Test }
    'spec' { & (Join-Path $PSScriptRoot 'scripts\sync-api-docs.ps1') }
}
