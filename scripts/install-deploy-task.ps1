#Requires -Version 5.1
<#
.SYNOPSIS
Legacy standalone deployment task installer (compatibility tooling).
.DESCRIPTION
Do not run against the centrally managed HomeLab clone. The shared HomeLab
Auto Deploy task manages Manim-CS via the registered application entry.
See docs/operations.md for current hosting instructions.
#>
[CmdletBinding(SupportsShouldProcess)]
param()

$ErrorActionPreference = 'Stop'
$name = 'Manim-CS Demo Auto Deploy'
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$script = Join-Path $PSScriptRoot 'deploy.ps1'
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
    -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -File `"$script`"" `
    -WorkingDirectory (Split-Path -Parent $PSScriptRoot)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$logon = New-ScheduledTaskTrigger -AtLogOn -User $user
# A separate repeating trigger also starts polling during the install session.
$timer = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes 1)
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Hours 1) -StartWhenAvailable
if ($PSCmdlet.ShouldProcess($name, "Register for $user")) {
    Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger @($logon, $timer) `
        -Principal $principal -Settings $settings -Force
}
