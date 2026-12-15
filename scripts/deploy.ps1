#Requires -Version 5.1
[CmdletBinding(DefaultParameterSetName='Poll')]
param(
    [Parameter(ParameterSetName='Force')][switch]$Force,
    [Parameter(ParameterSetName='Rollback')][switch]$Rollback,
    [Parameter(ParameterSetName='Status')][switch]$Status
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dir = Join-Path $root '.deploy'
$file = Join-Path $dir 'state.json'
$log = Join-Path $dir 'deploy.log'
$compose = @('compose', '--env-file', '.env.production', '-f', 'docker-compose.yml',
             '-f', 'docker-compose.ingress.yml')

function Write-DeployLog([string]$Message) {
    $line = "[$(Get-Date -Format s)] $Message"
    Add-Content -LiteralPath $log -Value $line -Encoding UTF8
    Write-Host $line
}

function Save-DeployState {
    # Keep the last good record intact if the process is interrupted mid-write.
    [IO.File]::WriteAllText("$file.tmp", ($state | ConvertTo-Json))
    if (Test-Path -LiteralPath $file) {
        [IO.File]::Replace("$file.tmp", $file, "$file.bak")
    } else {
        [IO.File]::Move("$file.tmp", $file)
    }
}

function Invoke-DeployGit {
    $result = & git @args
    if ($LASTEXITCODE -ne 0) { throw "Git $($args[0]) failed ($LASTEXITCODE)" }
    return $result
}

function Start-Release([string]$Commit) {
    Write-DeployLog "Checking out $Commit"
    Invoke-DeployGit checkout --quiet --detach --no-overwrite-ignore $Commit
    Write-DeployLog 'Building containers and waiting for health checks'
    & docker @compose up -d --build --wait --wait-timeout 180
    if ($LASTEXITCODE -ne 0) { throw "Compose failed ($LASTEXITCODE)" }

    # Give the edge proxy time to resolve the replacement containers.
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        Write-DeployLog "Checking public routes (attempt $attempt)"
        & $bash scripts/smoke-production.sh $base
        if ($LASTEXITCODE -eq 0) { return }
        if ($attempt -lt 3) { Start-Sleep -Seconds 5 }
    }
    throw 'Public smoke tests failed'
}

function Read-DeployState {
    if (Test-Path -LiteralPath $file) {
        return (Get-Content -LiteralPath $file -Raw | ConvertFrom-Json)
    }
    return [pscustomobject]@{ current = $null; previous = $null; blocked = @(); pending = $null }
}
if ($Status) { return Read-DeployState }

[IO.Directory]::CreateDirectory($dir) | Out-Null
$lock = [IO.File]::Open((Join-Path $dir 'deploy.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
$oldPrompt = $env:GIT_TERMINAL_PROMPT
Push-Location -LiteralPath $root
try {
    $state = Read-DeployState
    $env:GIT_TERMINAL_PROMPT = '0'
    if ($state.pending -and !($Force -or $Rollback)) {
        throw 'Unfinished deployment. Inspect the stack and run -Rollback or -Force.'
    }
    if ($Rollback) {
        $target = if ($state.pending) { $state.current } else { $state.previous }
        if (!$target) { throw 'No previous verified release' }
    } else {
        Invoke-DeployGit fetch --quiet origin refs/heads/production:refs/remotes/origin/production
        $target = Invoke-DeployGit rev-parse --verify refs/remotes/origin/production
        if (!$Force -and ($target -eq $state.current -or $target -in $state.blocked)) { return }
    }

    if (Invoke-DeployGit status --porcelain) { throw 'Deployment clone has local changes' }
    $head = Invoke-DeployGit rev-parse HEAD
    $gitDir = Split-Path -Parent (Split-Path -Parent (Get-Command git.exe).Source)
    $bash = Join-Path $gitDir 'bin\bash.exe'
    if (!(Test-Path -LiteralPath $bash)) { throw 'Git for Windows Bash is missing' }
    $url = Get-Content -LiteralPath '.env.production' | Where-Object { $_ -match '^APP_ORIGIN=' }
    $base = ($url -replace '^APP_ORIGIN=', '').Trim().TrimEnd('/')
    if ($base -notmatch '^https://[^/\s]+$') { throw 'Expected an HTTPS origin in APP_ORIGIN' }
    & docker info --format '{{.OSType}}' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Docker engine unavailable' }
    & docker @compose config --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Check production Compose configuration' }

    if ($state.pending) { $state.blocked += $state.pending }
    $state.pending = $target
    Save-DeployState
    try {
        Start-Release $target
    } catch {
        $failure = $_
        Write-DeployLog "Release $target failed. $failure"
        if ($target -notin $state.blocked) { $state.blocked += $target }
        Save-DeployState
        if ($state.current -and $state.current -ne $target) {
            Write-DeployLog "Restoring $($state.current)"
            try {
                Start-Release $state.current
            } catch {
                throw "CRITICAL rollback failed. $_"
            }
            Write-DeployLog 'Rollback verified'
        } else {
            Invoke-DeployGit checkout --quiet --detach --no-overwrite-ignore $head
            Write-DeployLog 'No distinct verified fallback. Inspect the stack manually.'
        }
        if ($target -ne $state.current) { $state.pending = $null }
        Save-DeployState
        throw $failure
    }

    if ($target -ne $state.current) {
        $state.previous = $state.current
        if ($Rollback) { $state.blocked += $state.previous }
    }
    $state.current = $target
    if (!$Rollback) { $state.blocked = @() }
    $state.pending = $null
    Save-DeployState
    Write-DeployLog "Verified $target"
} catch {
    Write-DeployLog "ERROR $_"
    throw
} finally {
    Pop-Location
    $env:GIT_TERMINAL_PROMPT = $oldPrompt
    $lock.Dispose()
}
