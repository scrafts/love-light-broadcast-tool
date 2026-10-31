param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][int]$ParentPid
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -Path (Join-Path $PSScriptRoot 'powerpoint-watch.cs') -ReferencedAssemblies 'System.Windows.Forms.dll', 'System.Core.dll', 'Microsoft.CSharp.dll'
[PowerPointPositionWatcher]::Run($FilePath, $ParentPid)
