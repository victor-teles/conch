import { dlopen, FFIType } from "bun:ffi";

import { wideString } from "./wide-string.ts";
import { createWindowsClipboardFormats } from "./windows-clipboard.ts";

export const openWindowsClipboardFormats = (): (() => string[] | null) => {
  try {
    const { symbols } = dlopen("user32.dll", {
      IsClipboardFormatAvailable: {
        args: [FFIType.u32],
        returns: FFIType.i32,
      },
      RegisterClipboardFormatW: { args: [FFIType.ptr], returns: FFIType.u32 },
    });
    return createWindowsClipboardFormats({
      isAvailable: (format) => symbols.IsClipboardFormatAvailable(format) !== 0,
      registerFormat: (name) =>
        symbols.RegisterClipboardFormatW(wideString(name)),
    });
  } catch (error) {
    console.error(`[clipboard] formats unavailable: ${String(error)}`);
    return () => null;
  }
};
