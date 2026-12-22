# Measures the desktop app itself (#481): processor (percent of one core), memory and GPU of SimLab
# and all its WebView2 processes, with nobody touching it: the launch page at rest, the window
# minimised, the window restored. It starts the program and closes only what it started.
#   powershell -ExecutionPolicy Bypass -File scripts/perf/measure-app.ps1 -Exe 'D:\SimLab\stem-sim-lab.exe'
param([Parameter(Mandatory)][string]$Exe, [int]$Rest = 20, [int]$Seconds = 8)

$p = Start-Process $Exe -PassThru
$t0 = Get-Date
while (-not $p.MainWindowHandle -or $p.MainWindowHandle -eq 0) {
  Start-Sleep -Milliseconds 100
  $p.Refresh()
  if (((Get-Date) - $t0).TotalSeconds -gt 30) { 'no window after 30 s'; return }
}
"window after $([math]::Round(((Get-Date) - $t0).TotalSeconds, 1)) s"

function Get-Tree($root) {
  $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine
  $ids = @($root)
  do {
    $more = @($all | Where-Object { $ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId })
    $ids += $more.ProcessId
  } while ($more.Count)
  $all | Where-Object { $ids -contains $_.ProcessId }
}

function Measure-App($name) {
  $tree = @(Get-Tree $p.Id)
  $before = @{}
  foreach ($q in $tree) {
    $x = Get-Process -Id $q.ProcessId -ErrorAction SilentlyContinue
    if ($x) { $before[$q.ProcessId] = $x.CPU }
  }
  $t = Get-Date
  Start-Sleep -Seconds $Seconds
  $s = ((Get-Date) - $t).TotalSeconds
  $cpu = 0; $ram = 0; $parts = @()
  foreach ($q in $tree) {
    $x = Get-Process -Id $q.ProcessId -ErrorAction SilentlyContinue
    if (-not $x -or -not $before.ContainsKey($q.ProcessId)) { continue }
    $c = [math]::Round(($x.CPU - $before[$q.ProcessId]) / $s * 100, 1)
    $m = [math]::Round($x.PrivateMemorySize64 / 1MB)
    $cpu += $c; $ram += $m
    $kind = if ($q.CommandLine -match '--type=([a-z\-]+)') { $matches[1] } else { $q.Name }
    if ($c -ge 1) { $parts += "$kind $c%" }
  }
  $gpu = 0
  $samples = (Get-Counter '\GPU Engine(*engtype_3D)\Utilization Percentage' -SampleInterval 3 -ErrorAction SilentlyContinue).CounterSamples
  foreach ($x in $samples) {
    if ($x.InstanceName -match '^pid_(\d+)_' -and $tree.ProcessId -contains [int]$matches[1]) { $gpu += $x.CookedValue }
  }
  "${name}: cpu $([math]::Round($cpu, 1))% of a core, ram $ram MB, gpu $([math]::Round($gpu, 1))%  $($parts -join ', ')"
}

Add-Type -Namespace Win -Name User -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int n);'
Start-Sleep -Seconds $Rest
Measure-App 'launch page at rest'
[void][Win.User]::ShowWindow($p.MainWindowHandle, 6)
Start-Sleep -Seconds 2
Measure-App 'minimised'
[void][Win.User]::ShowWindow($p.MainWindowHandle, 9)
Start-Sleep -Seconds 2
Measure-App 'restored'
[void]$p.CloseMainWindow()
if (-not $p.WaitForExit(8000)) { 'still open after 8 s: close it by hand' }
