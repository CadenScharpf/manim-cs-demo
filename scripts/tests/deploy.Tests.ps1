Describe 'Windows deployment using an isolated Git clone' {
    It 'promotes, rolls back and recovers from failed builds and health checks' {
# Local-only integration test. Real Git and Git Bash, disposable clone, fake Docker.
$ErrorActionPreference = 'Stop'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) "manimcs test $([guid]::NewGuid())"
$oldPath = $env:PATH
$deploy = '.\scripts\deploy.ps1'

function Assert-Deploy([bool]$Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
}

function Publish-TestRelease([string]$Version) {
    Set-Content -Path ../origin/version -Value $Version -Encoding ascii
    git -C ../origin add version
    git -C ../origin -c user.name=test -c user.email=test@example.org commit -qm $Version
    if ($LASTEXITCODE) { throw 'Commit failed' }
    git -C ../origin rev-parse HEAD
}

function Assert-DeployFailure([string]$Expected) {
    try { & $deploy } catch {
        if ("$_" -like "*$Expected*") { return }
        throw
    }
    throw "Expected $Expected"
}

New-Item -ItemType Directory -Path $testRoot | Out-Null
Push-Location -LiteralPath $testRoot
try {
    $env:PATH = "$testRoot;$oldPath"
    @'
@echo off
if "%1"=="info" exit /b 0
if "%8"=="config" exit /b 0
if not "%8"=="up" exit /b 2
type version >> .deploy\builds
if exist .deploy\offline exit /b 1
findstr /x badbuild version >nul && exit /b 1
exit /b 0
'@ | Set-Content docker.cmd -Encoding ascii
    Assert-Deploy ((Get-Command docker).Source -eq "$testRoot\docker.cmd") 'Missing Docker stub'
    git init -q -b production origin
    New-Item -ItemType Directory origin/scripts | Out-Null
    Copy-Item "$PSScriptRoot/../deploy.ps1" origin/scripts
    '.deploy/', '.env.production' | Set-Content origin/.gitignore -Encoding ascii
    '[[ "$1" == https://test.invalid ]] && ! grep -q badsmoke version' |
        Set-Content origin/scripts/smoke-production.sh -Encoding ascii
    git -C origin add .
    Set-Location origin
    $first = Publish-TestRelease first
    Set-Location ..
    git clone -q origin server
    Set-Location server
    'APP_ORIGIN=https://test.invalid' | Set-Content .env.production -Encoding ascii

    & $deploy
    & $deploy
    Assert-Deploy ((& $deploy -Status).current -eq $first) 'Initial deployment failed'
    Assert-Deploy (@(Get-Content .deploy/builds).Count -eq 1) 'Rebuilt unchanged release'
    $heldLock = [IO.File]::Open((Join-Path (Get-Location) '.deploy/deploy.lock'), 'Open', 'ReadWrite', 'None')
    try {
        $lockRefused = $false
        try { & $deploy -Force } catch { $lockRefused = $true }
        Assert-Deploy $lockRefused 'A second process acquired the deployment lock'
    } finally {
        $heldLock.Dispose()
    }
    $second = Publish-TestRelease second
    & $deploy
    & $deploy -Rollback
    & $deploy
    Assert-Deploy ((git rev-parse HEAD) -eq $first) 'Poll undid rollback'
    & $deploy -Force
    Assert-Deploy ((git rev-parse HEAD) -eq $second) 'Force failed'
    foreach ($bad in 'badbuild', 'badsmoke') {
        $failed = Publish-TestRelease $bad
        Assert-DeployFailure $(if ($bad -eq 'badbuild') { 'Compose failed' } else { 'smoke tests failed' })
        $before = @(Get-Content .deploy/builds).Count
        & $deploy
        $status = & $deploy -Status
        Assert-Deploy ($status.blocked -eq $failed -and !$status.pending) 'Missing failed commit'
        Assert-Deploy (@(Get-Content .deploy/builds).Count -eq $before) 'Retried blocked release'
        Assert-Deploy ((git rev-parse HEAD) -eq $second) 'Failed to restore previous checkout'
        Assert-Deploy ((Get-Content .deploy/builds -Tail 1) -eq 'second') 'Failed to rebuild fallback'
    }
    $fixed = Publish-TestRelease fixed
    Set-Content version dirty
    Assert-DeployFailure 'local changes'
    git restore version
    & $deploy
    Assert-Deploy ((& $deploy -Status).current -eq $fixed) 'New release did not recover'
    $broken = Publish-TestRelease broken
    New-Item -ItemType File .deploy/offline | Out-Null
    Assert-DeployFailure 'CRITICAL rollback failed'
    Assert-DeployFailure 'Unfinished deployment'
    Remove-Item -LiteralPath .deploy/offline
    & $deploy -Rollback
    & $deploy
    Assert-Deploy ((git rev-parse HEAD) -eq $fixed) 'Manual recovery failed'
    Assert-Deploy ($broken -in (& $deploy -Status).blocked) 'Failed release was unblocked'
    Write-Host 'Deployment tests passed'
} finally {
    $env:PATH = $oldPath
    Pop-Location
    if ((Split-Path $testRoot -Leaf) -match '^manimcs test [0-9a-f-]{36}$' -and
        (Split-Path $testRoot -Parent) -eq [IO.Path]::GetTempPath().TrimEnd('\')) {
        Remove-Item -LiteralPath $testRoot -Recurse -Force
    }
}
    }
}
