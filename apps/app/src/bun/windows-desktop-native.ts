import { dlopen, FFIType, ptr } from "bun:ffi";

import type { WindowHandle, WindowsDesktop } from "./windows-desktop.ts";

import { readWideString, wideString } from "./wide-string.ts";
import {
  isTaskbarClass,
  withFixedSize,
  withoutTaskbarButton,
} from "./windows-desktop.ts";

const GWL_STYLE = -16;
const GWL_EXSTYLE = -20;
// SWP_NOSIZE | NOMOVE | NOZORDER | NOACTIVATE | FRAMECHANGED | ASYNCWINDOWPOS
const REDRAW_FRAME = 0x40_37;
const WM_SETICON = 0x80;
const ICON_SIZES = [
  { kind: 0, pixels: 16 },
  { kind: 1, pixels: 32 },
] as const;
const IMAGE_ICON = 1;
const LR_LOADFROMFILE = 0x10;
const MAX_CLASS_NAME = 256;

const openUser32 = () =>
  dlopen("user32.dll", {
    GetClassNameW: {
      args: [FFIType.u64, FFIType.ptr, FFIType.i32],
      returns: FFIType.i32,
    },
    GetForegroundWindow: { args: [], returns: FFIType.u64 },
    GetWindowLongPtrW: {
      args: [FFIType.u64, FFIType.i32],
      returns: FFIType.i64,
    },
    GetWindowThreadProcessId: {
      args: [FFIType.u64, FFIType.ptr],
      returns: FFIType.u32,
    },
    IsWindow: { args: [FFIType.u64], returns: FFIType.i32 },
    LoadImageW: {
      args: [
        FFIType.u64,
        FFIType.ptr,
        FFIType.u32,
        FFIType.i32,
        FFIType.i32,
        FFIType.u32,
      ],
      returns: FFIType.u64,
    },
    PostMessageW: {
      args: [FFIType.u64, FFIType.u32, FFIType.u64, FFIType.u64],
      returns: FFIType.i32,
    },
    SetForegroundWindow: { args: [FFIType.u64], returns: FFIType.i32 },
    SetWindowLongPtrW: {
      args: [FFIType.u64, FFIType.i32, FFIType.i64],
      returns: FFIType.i64,
    },
    SetWindowPos: {
      args: [
        FFIType.u64,
        FFIType.u64,
        FFIType.i32,
        FFIType.i32,
        FFIType.i32,
        FFIType.i32,
        FFIType.u32,
      ],
      returns: FFIType.i32,
    },
  });

export const openWindowsDesktop = (): WindowsDesktop | null => {
  if (process.platform !== "win32") {
    return null;
  }
  try {
    const { symbols } = openUser32();
    const classOf = (handle: WindowHandle): string => {
      const name = new Uint16Array(MAX_CLASS_NAME);
      symbols.GetClassNameW(handle, ptr(name), MAX_CLASS_NAME);
      return readWideString(new Uint8Array(name.buffer));
    };
    return {
      fixSize: (handle) => {
        const style = symbols.GetWindowLongPtrW(handle, GWL_STYLE);
        symbols.SetWindowLongPtrW(handle, GWL_STYLE, withFixedSize(style));
        symbols.SetWindowPos(handle, 0n, 0, 0, 0, 0, REDRAW_FRAME);
      },
      focus: (handle) => symbols.SetForegroundWindow(handle) !== 0,
      foreground: () => symbols.GetForegroundWindow() || null,
      hideFromTaskbar: (handle) => {
        const style = symbols.GetWindowLongPtrW(handle, GWL_EXSTYLE);
        symbols.SetWindowLongPtrW(
          handle,
          GWL_EXSTYLE,
          withoutTaskbarButton(style)
        );
      },
      isOpen: (handle) => symbols.IsWindow(handle) !== 0,
      isOurs: (handle) => {
        const processId = new Uint32Array(1);
        symbols.GetWindowThreadProcessId(handle, ptr(processId));
        return processId[0] === process.pid;
      },
      isTaskbar: (handle) => isTaskbarClass(classOf(handle)),
      setIcon: (handle, iconPath) => {
        for (const { kind, pixels } of ICON_SIZES) {
          const icon = symbols.LoadImageW(
            0n,
            wideString(iconPath),
            IMAGE_ICON,
            pixels,
            pixels,
            LR_LOADFROMFILE
          );
          if (icon) {
            symbols.PostMessageW(handle, WM_SETICON, BigInt(kind), icon);
          }
        }
      },
    };
  } catch (error) {
    console.error(`[windows] user32 unavailable: ${String(error)}`);
    return null;
  }
};
