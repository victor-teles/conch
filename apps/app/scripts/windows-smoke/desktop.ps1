# What a person at the desk would do and see: windows, keys, clicks, screenshots.

Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Desktop {
  [StructLayout(LayoutKind.Sequential)]
  public struct Rect { public int Left, Top, Right, Bottom; }

  public class Window {
    public long Handle;
    public uint ProcessId;
    public string Title;
    public string ClassName;
    public bool Visible;
    public Rect Bounds;
    public Rect Content;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct KeyboardInput {
    public ushort Key, Scan;
    public uint Flags, Time;
    public IntPtr Extra;
  }

  // INPUT on x64: a 4-byte type, padding, then a union as large as MOUSEINPUT.
  [StructLayout(LayoutKind.Explicit, Size = 40)]
  struct Input {
    [FieldOffset(0)] public uint Type;
    [FieldOffset(8)] public KeyboardInput Keyboard;
  }

  delegate bool EnumProc(IntPtr window, IntPtr data);

  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc visit, IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect bounds);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Rect bounds);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
  [DllImport("user32.dll")] static extern uint MapVirtualKeyW(uint code, uint kind);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, Input[] inputs, int size);

  const uint KeyUp = 0x2, Unicode = 0x4;

  public static void UsePhysicalPixels() {
    SetProcessDpiAwarenessContext(new IntPtr(-4));
  }

  public static List<Window> Windows() {
    var found = new List<Window>();
    EnumWindows((handle, _) => {
      var window = new Window { Handle = handle.ToInt64(), Visible = IsWindowVisible(handle) };
      var text = new StringBuilder(256);
      GetWindowTextW(handle, text, text.Capacity);
      window.Title = text.ToString();
      GetClassNameW(handle, text, text.Capacity);
      window.ClassName = text.ToString();
      GetWindowThreadProcessId(handle, out window.ProcessId);
      GetWindowRect(handle, out window.Bounds);
      GetClientRect(handle, out window.Content);
      found.Add(window);
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static long Foreground() { return GetForegroundWindow().ToInt64(); }

  static Input Key(ushort key, ushort scan, uint flags) {
    return new Input { Type = 1, Keyboard = new KeyboardInput { Key = key, Scan = scan, Flags = flags } };
  }

  static void Send(List<Input> inputs) {
    var sent = SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<Input>());
    if (sent != inputs.Count) {
      throw new InvalidOperationException("SendInput error " + Marshal.GetLastWin32Error());
    }
  }

  // Chromium reads `event.code` from the scan code, so it has to be real.
  public static void Press(params ushort[] keys) {
    var inputs = new List<Input>();
    foreach (var key in keys) {
      inputs.Add(Key(key, (ushort)MapVirtualKeyW(key, 0), 0));
    }
    for (var index = keys.Length - 1; index >= 0; index--) {
      inputs.Add(Key(keys[index], (ushort)MapVirtualKeyW(keys[index], 0), KeyUp));
    }
    Send(inputs);
  }

  public static void Type(string text) {
    var inputs = new List<Input>();
    foreach (var letter in text) {
      inputs.Add(Key(0, letter, Unicode));
      inputs.Add(Key(0, letter, Unicode | KeyUp));
    }
    Send(inputs);
  }

  public static void Move(int x, int y) { SetCursorPos(x, y); }

  public static void Click(int x, int y) {
    Move(x, y);
    mouse_event(0x2, 0, 0, 0, UIntPtr.Zero);
    mouse_event(0x4, 0, 0, 0, UIntPtr.Zero);
  }
}
'@

$KEYS = @{ Alt = 0x12; Ctrl = 0x11; Enter = 0x0D; Esc = 0x1B; F4 = 0x73; K = 0x4B; Shift = 0x10; Space = 0x20 }

function Send-Chord([string[]]$Names) {
  [Desktop]::Press([uint16[]]($Names | ForEach-Object { $KEYS[$_] }))
}

function Get-ScreenBitmap {
  $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bitmap = [System.Drawing.Bitmap]::new($bounds.Width, $bounds.Height)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
  } finally {
    $graphics.Dispose()
  }
  $bitmap
}

# Compares a grid of pixels inside the window, which is enough to tell one
# screen of the app from another.
function Get-WindowPixels($Window) {
  $bitmap = Get-ScreenBitmap
  $r = $Window.Bounds
  for ($y = $r.Top + 40; $y -lt $r.Bottom - 5; $y += 4) {
    for ($x = $r.Left + 5; $x -lt $r.Right - 5; $x += 4) { $bitmap.GetPixel($x, $y).ToArgb() }
  }
  $bitmap.Dispose()
}

function Test-Changed([int[]]$Before, [int[]]$After) {
  $changed = 0
  for ($i = 0; $i -lt [Math]::Min($Before.Count, $After.Count); $i += 1) {
    if ($Before[$i] -ne $After[$i]) { $changed += 1 }
  }
  $changed -gt 100
}

function Wait-Until([scriptblock]$Condition, [double]$Seconds) {
  $clock = [System.Diagnostics.Stopwatch]::StartNew()
  do {
    $value = & $Condition
    if ($value) { return $value }
    Start-Sleep -Milliseconds 200
  } while ($clock.Elapsed.TotalSeconds -lt $Seconds)
  $null
}
