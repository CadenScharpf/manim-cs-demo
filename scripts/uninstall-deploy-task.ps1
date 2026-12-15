#Requires -Version 5.1
[CmdletBinding(SupportsShouldProcess)]
param()

$ErrorActionPreference = 'Stop'
$name = 'Manim-CS Demo Auto Deploy'
if ($PSCmdlet.ShouldProcess($name, 'Remove scheduled task')) {
    Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false
}
