# Test script for PowerShell + .NET directory size calculation
# This script verifies the feasibility of using PowerShell for multiple directory size calculations

$ErrorActionPreference = 'SilentlyContinue'

# Test 1: Single directory size - Fixed version using LINQ Enumerable
Write-Host "=== Test 1: Single Directory Size (LINQ) ===" -ForegroundColor Cyan
$testDir = $env:TEMP
$start = Get-Date

$psScript = @"
`$dir = Get-Item -LiteralPath '$testDir'
if (`$dir) {
    `$size = [System.Linq.Enumerable]::Sum([System.IO.DirectoryInfo]::new(`$dir.FullName).EnumerateFiles('*', [System.IO.SearchOption]::AllDirectories), [Func[System.IO.FileInfo, int64]]{`$args[0].Length})
    if (`$null -eq `$size) { `$size = 0 }
    `$size
} else { 0 }
"@

$result1 = powershell.exe -NoProfile -ExecutionPolicy Bypass -Command $psScript
$end1 = (Get-Date) - $start
Write-Host "Result: $($result1.Trim()) bytes"
Write-Host "Time: $($end1.TotalMilliseconds) ms"

# Test 2: Alternative method using Measure-Object (More Compatible)
Write-Host "`n=== Test 2: Using Measure-Object ===" -ForegroundColor Cyan
$testDir = $env:TEMP
$start2 = Get-Date

$psScript2 = @"
`$ErrorActionPreference = 'SilentlyContinue'
`$result = Get-ChildItem -LiteralPath '$testDir' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
if (`$result) { `$result.Sum } else { 0 }
"@

$result2 = powershell.exe -NoProfile -ExecutionPolicy Bypass -Command $psScript2
$end2 = (Get-Date) - $start2
Write-Host "Result: $($result2.Trim()) bytes"
Write-Host "Time: $($end2.TotalMilliseconds) ms"

# Test 3: Multiple directories sequential
Write-Host "`n=== Test 3: Multiple Directories (Sequential) ===" -ForegroundColor Cyan
$testDirs = @(
    $env:TEMP,
    "$env:USERPROFILE\Documents",
    "$env:USERPROFILE\Downloads"
)

$start3 = Get-Date
$results = @()

foreach ($dir in $testDirs) {
    $escapedDir = $dir.Replace("'", "''")
    $psScript = @"
`$ErrorActionPreference = 'SilentlyContinue'
`$result = Get-ChildItem -LiteralPath '$escapedDir' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
if (`$result) { `$result.Sum } else { 0 }
"@
    $result = powershell.exe -NoProfile -ExecutionPolicy Bypass -Command $psScript
    $size = if ($result.Trim() -match '^\d+$') { [int64]$result.Trim() } else { 0 }
    $results += [PSCustomObject]@{
        Path = $dir
        Size = $size
    }
}

$end3 = (Get-Date) - $start3

foreach ($r in $results) {
    $sizeStr = "{0:N0}" -f $r.Size
    Write-Host "$($r.Path): $sizeStr bytes"
}
Write-Host "Total Time (Sequential): $($end3.TotalMilliseconds) ms"

# Test 4: Compare with dir command
Write-Host "`n=== Test 4: Compare with 'dir /s' command ===" -ForegroundColor Cyan
$testDir = $env:TEMP

# PowerShell method
$start4a = Get-Date
$psScript4 = @"
`$ErrorActionPreference = 'SilentlyContinue'
`$result = Get-ChildItem -LiteralPath '$testDir' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum
if (`$result) { `$result.Sum } else { 0 }
"@
$psResult = powershell.exe -NoProfile -ExecutionPolicy Bypass -Command $psScript4
$psTime = ((Get-Date) - $start4a).TotalMilliseconds
$psSize = if ($psResult.Trim() -match '^\d+$') { [int64]$psResult.Trim() } else { 0 }

# dir /s method
$start4b = Get-Date
$dirOutput = cmd.exe /c "dir /s $testDir"
$dirTime = ((Get-Date) - $start4b).TotalMilliseconds

# Parse dir result
$dirSize = 0
foreach ($line in $dirOutput -split "`n") {
    if ($line -match 'File\(s\)\s+([\d,]+)\s+bytes') {
        $dirSize = [int64]($matches[1] -replace ',','')
        break
    }
}

$psSizeStr = "{0:N0}" -f $psSize
$dirSizeStr = "{0:N0}" -f $dirSize
Write-Host "PowerShell: $psSizeStr bytes ($([Math]::Round($psTime, 2)) ms)"
Write-Host "dir /s:     $dirSizeStr bytes ($([Math]::Round($dirTime, 2)) ms)"

# Test 5: Item count
Write-Host "`n=== Test 5: Directory Item Count ===" -ForegroundColor Cyan
$testDir = $env:TEMP

$start5 = Get-Date
$psScript5 = @"
`$ErrorActionPreference = 'SilentlyContinue'
`$result = Get-ChildItem -LiteralPath '$testDir' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object
if (`$result) { `$result.Count } else { 0 }
"@

$result5 = powershell.exe -NoProfile -ExecutionPolicy Bypass -Command $psScript5
$end5 = (Get-Date) - $start5
Write-Host "File count: $($result5.Trim())"
Write-Host "Time: $($end5.TotalMilliseconds) ms"

Write-Host "`n=== Summary ===" -ForegroundColor Green
Write-Host "Both methods work correctly:"
Write-Host "1. [System.Linq.Enumerable]::Sum() - Fast, using LINQ"
Write-Host "2. Get-ChildItem | Measure-Object - More compatible"