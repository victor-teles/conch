# Starts the built app on a real Windows desktop and uses it like a person
# would. Every check runs even after one fails; the exit code tells the result.
param(
  [Parameter(Mandatory)][string]$Bundle,
  [Parameter(Mandatory)][string]$InstallerZip,
  [Parameter(Mandatory)][string]$OutDir
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest
. "$PSScriptRoot/desktop.ps1"

$DATA_DIR = Join-Path $env:LOCALAPPDATA "Conch"
$LOG = Join-Path $DATA_DIR "Logs\conch.log"
$KEY = Join-Path $DATA_DIR ".key"
$KEY_PREFIX = "conch-key:v1:dpapi:"
$INSTALL_DIR = Join-Path $env:LOCALAPPDATA "dev.useconch.app\canary\app"
$UNPACK_DIR = Join-Path ([System.IO.Path]::GetTempPath()) "conch-smoke"
# No release has a Windows feed yet, so the background check has nothing to read.
$EXPECTED_ERRORS = "\[updater\] background check failed"

$results = [System.Collections.Generic.List[object]]::new()
$shots = 0
$appDir = $null

function Check([string]$Name, [bool]$Passed, [string]$Detail = "") {
  $results.Add([pscustomobject]@{ Check = $Name; Detail = $Detail; Passed = $Passed })
  $mark = if ($Passed) { "PASS" } else { "FAIL" }
  Write-Host "$mark  $Name$(if ($Detail) { "  ($Detail)" })"
}

function Step([string]$Name, [scriptblock]$Body) {
  Write-Host "`n== $Name"
  try { & $Body } catch {
    Check "$Name finished" $false "$_ at line $($_.InvocationInfo.ScriptLineNumber)"
    Save-Shot "failed-$($Name -replace '\W+', '-')"
  }
}

function Save-Shot([string]$Name) {
  $script:shots += 1
  $bitmap = Get-ScreenBitmap
  $bitmap.Save((Join-Path $OutDir ("{0:d2}-{1}.png" -f $shots, $Name)), [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
}

function Get-AppProcesses([string]$Dir = $appDir) {
  Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith("$Dir\", "OrdinalIgnoreCase") }
}

function Get-AppWindows {
  $ids = @(Get-AppProcesses | ForEach-Object Id)
  [Desktop]::Windows() | Where-Object { $_.ProcessId -in $ids -and $_.ClassName -eq "BasicWindowClass" }
}

function Get-VisibleWindow([string]$Title) {
  Get-AppWindows | Where-Object { $_.Visible -and $_.Title -eq $Title } | Select-Object -First 1
}

function Get-Launcher { Get-VisibleWindow "Conch" }

function Test-Alive {
  @(Get-AppProcesses | Where-Object ProcessName -eq "bun").Count -eq 1
}

function Get-Log {
  if (Test-Path $LOG) { Get-Content $LOG }
}

function Get-HotkeyLines { Get-Log | Where-Object { $_ -match "\[launcher\] hotkey " } }

function Start-App {
  $before = @(Get-HotkeyLines).Count
  Start-Process (Join-Path $appDir "bin\launcher.exe")
  [bool](Wait-Until { @(Get-HotkeyLines).Count -gt $before } 90)
}

function Stop-App {
  Get-AppProcesses | Stop-Process -Force -ErrorAction SilentlyContinue
  Wait-Until { @(Get-AppProcesses).Count -eq 0 } 10 | Out-Null
  # WebView2 leaves its profile locked until its own processes are gone.
  Start-Sleep -Seconds 2
}

function Get-UninstallCommand {
  Get-ChildItem "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall" -ErrorAction SilentlyContinue |
    Where-Object { $_.PSChildName -like "*useconch*" } |
    ForEach-Object { $_.GetValue("QuietUninstallString") } |
    Select-Object -First 1
}

function Select-Backdrop {
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  [Desktop]::Click($area.Left + 20, $area.Bottom - 20)
  [bool](Wait-Until { [Desktop]::Foreground() -eq $backdropWindow.Handle } 5)
}

function Open-Launcher {
  Send-Chord Alt, Shift, Space
  $window = Wait-Until { Get-Launcher } 5
  # The panel springs in and the native window follows its height.
  Start-Sleep -Seconds 2
  if ($window) { Get-Launcher }
}

function Close-Launcher {
  for ($press = 0; $press -lt 8 -and (Get-Launcher); $press += 1) {
    Send-Chord Esc
    Start-Sleep -Milliseconds 700
  }
  -not (Get-Launcher)
}

function Test-SameColor($A, $B, [int]$Tolerance) {
  [Math]::Abs($A.R - $B.R) -le $Tolerance -and
  [Math]::Abs($A.G - $B.G) -le $Tolerance -and
  [Math]::Abs($A.B - $B.B) -le $Tolerance
}

function Test-Transparency($Window) {
  $r = $Window.Bounds
  $screen = Get-ScreenBitmap
  $backdrop = $screen.GetPixel(20, 20)
  $corners = @(
    @(($r.Left + 1), ($r.Top + 1)), @(($r.Right - 2), ($r.Top + 1)),
    @(($r.Left + 1), ($r.Bottom - 2)), @(($r.Right - 2), ($r.Bottom - 2))
  ) | ForEach-Object { $screen.GetPixel($_[0], $_[1]) }
  $panel = $screen.GetPixel([int](($r.Left + $r.Right) / 2), $r.Top + 30)
  $clear = @($corners | Where-Object { Test-SameColor $_ $backdrop 48 }).Count
  Check "the window's corners show what is behind it" ($clear -eq 4) "corners $($corners -join ' ')"
  Check "the panel is drawn" (-not (Test-SameColor $panel $backdrop 48)) "$panel"
  $screen.Dispose()
}

New-Item -ItemType Directory -Force $OutDir, $UNPACK_DIR | Out-Null
[Desktop]::UsePhysicalPixels()
Write-Host "User $env:USERNAME, session $((Get-Process -Id $PID).SessionId), interactive $([Environment]::UserInteractive)"
try { Set-DisplayResolution -Width 1920 -Height 1080 -Force | Out-Null } catch { Write-Host "Resolution unchanged: $_" }
$backdropProcess = Start-Process pwsh -PassThru -WindowStyle Hidden -ArgumentList "-NoProfile", "-File", "`"$PSScriptRoot\backdrop.ps1`""

try {
  $backdropWindow = Wait-Until { [Desktop]::Windows() | Where-Object { $_.Visible -and $_.Title -eq "Smoke Backdrop" } | Select-Object -First 1 } 30

  Step "Desktop" {
    Check "the runner has a desktop" ($null -ne $backdropWindow)
    Check "another app has the focus" (Select-Backdrop)
    Save-Shot "desktop"
  }

  Step "First launch" {
    & "$env:SystemRoot\System32\tar.exe" -xf $Bundle -C $UNPACK_DIR
    if ($LASTEXITCODE -ne 0) { throw "tar failed" }
    $script:appDir = (Get-ChildItem $UNPACK_DIR -Directory | Select-Object -First 1).FullName
    Check "the log shows the launcher starting" (Start-App) "$(Get-HotkeyLines | Select-Object -Last 1)"
    Start-Sleep -Seconds 20
    Check "the app is alive after 20 s" (Test-Alive)
    Check "the hotkey is registered" ("$(Get-HotkeyLines | Select-Object -Last 1)" -match "hotkey .+: (monitor|system)$")
    $welcome = Get-VisibleWindow "Welcome to Conch"
    Check "the Welcome window is open" ($null -ne $welcome)
    Check "the launcher stays hidden" ($null -eq (Get-Launcher))
    $content = $welcome.Content
    Check "Welcome is 640 by 560" ($content.Right -eq 640 -and $content.Bottom -eq 560) "$($content.Right) x $($content.Bottom)"
    Save-Shot "welcome"
    $before = Get-WindowPixels $welcome
    Send-Chord Enter
    Start-Sleep -Seconds 2
    Check "Welcome listens to the keyboard without a click" (Test-Changed $before (Get-WindowPixels $welcome))
    Save-Shot "welcome-hotkey"
    Send-Chord Alt, F4
    Check "Alt+F4 closes Welcome" ([bool](Wait-Until { -not (Get-VisibleWindow "Welcome to Conch") } 5))
    Start-Sleep -Seconds 1
    $config = Get-Content (Join-Path $DATA_DIR "conch.json") -Raw | ConvertFrom-Json
    Check "closing Welcome is remembered" ($config.onboarding.outcome -eq "closed") "$($config.onboarding.outcome)"
    Check "the app stays alive without Welcome" (Test-Alive)
  }

  Step "Hotkey and focus" {
    Select-Backdrop | Out-Null
    $launcher = Open-Launcher
    Check "the hotkey shows the launcher" ($null -ne $launcher) "$($launcher.Bounds | ConvertTo-Json -Compress)"
    Check "the launcher has the focus" ([Desktop]::Foreground() -eq $launcher.Handle)
    Save-Shot "launcher"
    Test-Transparency $launcher
    Check "Esc hides it" (Close-Launcher)
    Check "the focus goes back to the other app" ([bool](Wait-Until { [Desktop]::Foreground() -eq $backdropWindow.Handle } 3))
    Open-Launcher | Out-Null
    Send-Chord Alt, Shift, Space
    Check "the hotkey hides it too" ([bool](Wait-Until { -not (Get-Launcher) } 5))
    Open-Launcher | Out-Null
    Select-Backdrop | Out-Null
    Check "a click elsewhere hides it" ([bool](Wait-Until { -not (Get-Launcher) } 5))
    Open-Launcher | Out-Null
    Send-Chord Alt, F4
    Check "Alt+F4 only hides it" ([bool](Wait-Until { -not (Get-Launcher) } 5))
    Check "the app survives Alt+F4" (Test-Alive)
  }

  Step "Sample database" {
    Select-Backdrop | Out-Null
    Open-Launcher | Out-Null
    [Desktop]::Type("sample")
    Start-Sleep -Seconds 1
    Save-Shot "search"
    Send-Chord Enter
    Check "something was encrypted" ([bool](Wait-Until { Test-Path $KEY } 30))
    Start-Sleep -Seconds 3
    $isProtected = (Test-Path $KEY) -and (Get-Content $KEY -Raw).StartsWith($KEY_PREFIX, "Ordinal")
    Check "the key is protected with DPAPI" $isProtected
    Save-Shot "sample-added"
    Close-Launcher | Out-Null
    Open-Launcher | Out-Null
    Save-Shot "root"
    [Desktop]::Type("Revenue by month")
    Start-Sleep -Seconds 1
    Send-Chord Ctrl, K
    Start-Sleep -Seconds 1
    Save-Shot "actions"
    Send-Chord Esc
    Start-Sleep -Seconds 1
    Send-Chord Enter
    Start-Sleep -Seconds 6
    Save-Shot "answer"
    Test-Transparency (Get-Launcher)
    Check "Esc closes the answer" (Close-Launcher)
  }

  Step "Resting pointer" {
    Select-Backdrop | Out-Null
    $launcher = Open-Launcher
    $pointerAway = Get-WindowPixels $launcher
    Close-Launcher | Out-Null
    $x = [int](($launcher.Bounds.Left + $launcher.Bounds.Right) / 2)
    $y = $launcher.Bounds.Top + 317
    [Desktop]::Move($x, $y)
    $pointerOver = Get-WindowPixels (Open-Launcher)
    Check "opening under a still pointer keeps the selection" (-not (Test-Changed $pointerAway $pointerOver))
    Save-Shot "resting-pointer"
    # The first move only tells the app where the pointer rests.
    foreach ($step in 1..5) {
      [Desktop]::Move($x + 2 * $step, $y + $step)
      Start-Sleep -Milliseconds 50
    }
    Start-Sleep -Seconds 1
    Check "moving the pointer picks a row" (Test-Changed $pointerOver (Get-WindowPixels $launcher))
    Save-Shot "moved-pointer"
    Close-Launcher | Out-Null
  }

  Step "Second copy" {
    $second = Start-Process (Join-Path $appDir "bin\launcher.exe") -PassThru
    Check "a second copy shows the first" ([bool](Wait-Until { Get-Launcher } 10))
    Check "the second copy ends" ($second.WaitForExit(20000))
    Check "one copy is left" (Test-Alive)
  }

  Step "Next launch" {
    Stop-App
    Select-Backdrop | Out-Null
    Check "the app starts again" (Start-App)
    Start-Sleep -Seconds 5
    Check "the launcher shows at launch" ($null -ne (Get-Launcher))
    Save-Shot "next-launch"
    Send-Chord Esc
    Check "it listens to the keyboard without a click" ([bool](Wait-Until { -not (Get-Launcher) } 5))
    Stop-App
  }

  Step "Installer" {
    $setupDir = Join-Path $UNPACK_DIR "setup"
    Expand-Archive $InstallerZip $setupDir
    $script:appDir = $INSTALL_DIR
    $before = @(Get-HotkeyLines).Count
    Start-Process (Get-ChildItem $setupDir -Filter "*-Setup-canary.exe" | Select-Object -First 1).FullName
    Check "the installer registers the app" ([bool](Wait-Until { Get-UninstallCommand } 120))
    Start-Sleep -Seconds 5
    Save-Shot "installer-done"
    $dialog = [Desktop]::Windows() | Where-Object { $_.Visible -and $_.Title -eq "Conch Setup" } | Select-Object -First 1
    Check "the installer says it is done" ([bool]$dialog)
    # The Close button of a Windows task dialog, from its bottom right corner.
    if ($dialog) { [Desktop]::Click($dialog.Bounds.Right - 45, $dialog.Bounds.Bottom - 21) }
    $started = [bool](Wait-Until { @(Get-HotkeyLines).Count -gt $before } 60)
    Check "closing the installer starts the app" $started
    Start-Sleep -Seconds 5
    Check "the installed app is alive" (Test-Alive)
    Check "it can open at login" ($started -and -not (Get-Log | Select-Object -Last 4 | Select-String "[login-item] unavailable" -SimpleMatch))
    Save-Shot "installed"
    Invoke-Expression "& $(Get-UninstallCommand)"
    Check "the uninstaller removes the app" ([bool](Wait-Until { -not (Test-Path (Join-Path $INSTALL_DIR "bin")) } 60))
    Check "it keeps the app data" (Test-Path $KEY)
  }

  Step "Log" {
    $bad = @(Get-Log | Where-Object { $_ -match "^\S+ error |\[crash\]|\[rpc\] err " -and $_ -notmatch $EXPECTED_ERRORS })
    Check "the log has no errors" ($bad.Count -eq 0) ($bad -join " | ")
  }
} finally {
  if ($appDir) { Get-AppProcesses | Stop-Process -Force -ErrorAction SilentlyContinue }
  Stop-Process $backdropProcess -Force -ErrorAction SilentlyContinue
  if (Test-Path $LOG) { Copy-Item $LOG $OutDir }
  $results | ConvertTo-Json | Set-Content (Join-Path $OutDir "results.json")
}

$failed = @($results | Where-Object { -not $_.Passed })
Write-Host "`n$($results.Count - $failed.Count) of $($results.Count) checks passed"
exit [Math]::Min($failed.Count, 1)
