# scripts/common.ps1 - helpers shared by index.ps1, init.ps1, run.ps1 and web.ps1 (dot-sourced).
# Every dotnet call passes --project, so the caller's location never changes.

$RepoRoot = Split-Path -Parent $PSScriptRoot
$ApiDir = Join-Path $RepoRoot 'Recall.Api'
$WebDir = Join-Path $RepoRoot 'Recall.Web'

# A port: from the environment, else from this folder's own .env, else the normal one.
function Get-Port([string]$Name, [int]$Normal) {
    $value = [Environment]::GetEnvironmentVariable($Name)
    $file = Join-Path $RepoRoot '.env'
    if (-not $value -and (Test-Path -LiteralPath $file)) {
        $value = Get-Content -LiteralPath $file |
            ForEach-Object { if ($_ -match "^\s*$Name\s*=\s*(\d+)\s*$") { $Matches[1] } } | Select-Object -Last 1
    }
    if ($value) { [int]$value } else { $Normal }
}
$ApiPort = Get-Port 'RECALL_API_PORT' 25080
$WebPort = Get-Port 'RECALL_WEB_PORT' 25173
$DbPort = Get-Port 'RECALL_DB_PORT' 25432

# Put a dotnet that has a .NET 10 SDK first on this session's PATH. Windows puts the machine PATH
# before the user PATH, so a C:\Program Files\dotnet without an SDK (runtime only) would shadow a
# per-user SDK and every call would fail with "No .NET SDKs were found". Candidates: DOTNET_ROOT,
# the per-user installs (%LOCALAPPDATA%\uni-tools\dotnet, dotnet-install.ps1's default
# %LOCALAPPDATA%\Microsoft\dotnet, ~\.dotnet), then PATH and Program Files.
function Use-DotnetSdk {
    $candidates = @(
        $env:DOTNET_ROOT
        (Join-Path $env:LOCALAPPDATA 'uni-tools\dotnet')
        (Join-Path $env:LOCALAPPDATA 'Microsoft\dotnet')
        (Join-Path $HOME '.dotnet')
        (Get-Command dotnet -CommandType Application -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source |
            ForEach-Object { Split-Path -Parent $_ })
        (Join-Path $env:ProgramFiles 'dotnet')
    ) | Where-Object { $_ } | Select-Object -Unique
    foreach ($dir in $candidates) {
        if (-not (Test-Path -LiteralPath (Join-Path $dir 'dotnet.exe'))) { continue }
        if (-not (Get-ChildItem -LiteralPath (Join-Path $dir 'sdk') -Directory -Filter '10.*' -ErrorAction SilentlyContinue)) { continue }
        $dir = $dir.TrimEnd('\')
        $env:Path = (@($dir) + @($env:Path -split ';' | Where-Object { $_ -and $_.TrimEnd('\') -ne $dir })) -join ';'
        $env:DOTNET_ROOT = $dir   # the API's apphost finds the 10.x runtime here
        return $true
    }
    $script:DotnetCandidates = $candidates
    $false
}

# init.ps1 / run.ps1: stop with instructions instead of failing on every dotnet call.
function Assert-DotnetSdk {
    if ($script:DotnetReady) { return }
    throw ("No .NET 10 SDK found (checked: $($script:DotnetCandidates -join '; ')).`n" +
        "Install it without admin rights:`n" +
        "  & ([scriptblock]::Create((irm https://dot.net/v1/dotnet-install.ps1))) -Channel 10.0`n" +
        "then open a new terminal and re-run.")
}
$DotnetReady = Use-DotnetSdk

# Processes listening on a local TCP port (none when free; Windows only).
function Get-PortOwner([int]$Port) {
    if (-not (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue)) { return }
    # Asked first because it is instant; Get-NetTCPConnection takes seconds.
    $used = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($used.Port -notcontains $Port) { return }
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }
}

# True when the process runs from a folder of this checkout (the API's or the web app's).
function Test-OwnProcess($Process, [string]$Dir) {
    $cmdline = (Get-CimInstance Win32_Process -Filter "ProcessId=$($Process.Id)" -ErrorAction SilentlyContinue).CommandLine
    if (-not $cmdline) { return $false }
    $cmdline.Replace('/', '\').IndexOf("$Dir\", [StringComparison]::OrdinalIgnoreCase) -ge 0
}

# Host/port the API will use: ConnectionStrings:Default from the environment, else user secrets,
# else the local database on this folder's own port.
function Get-DbTarget {
    $cs = $env:ConnectionStrings__Default
    if (-not $cs) {
        $cs = dotnet user-secrets list --project $ApiDir 2>$null |
            ForEach-Object { if ($_ -match '^ConnectionStrings:Default\s*=\s*(.+)$') { $Matches[1] } } |
            Select-Object -First 1
    }
    $target = [pscustomobject]@{ Host = 'localhost'; Port = $DbPort; Local = -not $cs }
    if ($cs) {
        if ($cs -match '(?i)(?:^|;)\s*(?:Host|Server)\s*=\s*([^;]+)') { $target.Host = $Matches[1].Trim() }
        $target.Port = if ($cs -match '(?i)(?:^|;)\s*Port\s*=\s*(\d+)') { [int]$Matches[1] } else { 5432 }
    }
    $target
}

function Test-JwtSecret {
    [bool](dotnet user-secrets list --project $ApiDir 2>$null | Where-Object { $_ -match '^Jwt:Secret\s*=' })
}

# TCP probe with a short timeout (works in Windows PowerShell 5.1 and pwsh 7).
function Test-DbReachable([string]$DbHost, [int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try { return $client.ConnectAsync($DbHost, $Port).Wait(1500) -and $client.Connected }
    catch { return $false }
    finally { $client.Dispose() }
}

# Name of the Docker container, running or stopped, that publishes this port.
function Get-DbContainer([int]$Port) {
    $ids = @(docker ps -aq 2>$null)
    if (-not $ids) { return }
    docker inspect -f '{{.Name}} {{json .HostConfig.PortBindings}}' $ids 2>$null |
        Where-Object { $_ -match ('"HostPort":"{0}"' -f $Port) } |
        Select-Object -First 1 | ForEach-Object { ($_ -split ' ')[0].TrimStart('/') }
}

# Starts Docker Desktop when its engine is down; true when the engine answers.
function Start-DockerEngine {
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { return $true }
    $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (-not (Test-Path $desktop)) { return $false }
    Write-Host "Docker engine not running - starting Docker Desktop..." -ForegroundColor Yellow
    Start-Process $desktop
    for ($i = 0; $i -lt 60; $i++) {
        docker info *> $null
        if ($LASTEXITCODE -eq 0) { return $true }
        Start-Sleep -Seconds 2
    }
    $false
}

# A PostgreSQL that already answers is used as it is (any local install). Otherwise the Docker container
# on its port is started, or created once. Returns whether the database answers; says why when not.
function Start-Database {
    $db = Get-DbTarget
    $at = "$($db.Host):$($db.Port)"
    if (Test-DbReachable $db.Host $db.Port) {
        Write-Host "PostgreSQL is reachable at $at." -ForegroundColor Green
        return $true
    }
    $why = if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { 'Docker is not installed to start one' }
    elseif ($db.Host -notin 'localhost', '127.0.0.1') { 'it is on another computer' }
    elseif (-not (Start-DockerEngine)) { 'the Docker engine did not start' }
    if (-not $why) {
        $name = Get-DbContainer $db.Port
        if ($name) { docker start $name *> $null }
        elseif ($db.Port -ne $DbPort) { $why = 'the connection string names a port of your own' }
        else {
            $name = if ($DbPort -eq 25432) { 'recall-pg' } else { "recall-pg-$DbPort" }
            docker run -d --name $name -e POSTGRES_USER=recall -e POSTGRES_PASSWORD=recall -e POSTGRES_DB=recall `
                -p "127.0.0.1:${DbPort}:5432" postgres:16-alpine *> $null
        }
        if (-not $why -and $LASTEXITCODE -ne 0) { $why = "the container '$name' did not start, see: docker logs $name" }
    }
    for ($i = 0; -not $why -and $i -lt 30; $i++) {
        docker exec $name pg_isready *> $null
        if ($LASTEXITCODE -eq 0 -and (Test-DbReachable $db.Host $db.Port)) {
            Write-Host "PostgreSQL container '$name' runs at $at." -ForegroundColor Green
            return $true
        }
        Start-Sleep -Seconds 1
    }
    if (-not $why) { $why = "the container '$name' did not answer within 30 s" }
    Write-Host "No PostgreSQL answers at $at ($why)." -ForegroundColor Red
    Write-Host "Start one there and run this again. Another server: " -ForegroundColor Yellow
    Write-Host '  dotnet user-secrets set "ConnectionStrings:Default" "Host=...;Port=...;..." --project Recall.Api' -ForegroundColor Yellow
    $false
}
