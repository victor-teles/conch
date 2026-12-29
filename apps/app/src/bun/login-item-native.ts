import type { Pointer } from "bun:ffi";

import { CString, dlopen, FFIType, linkSymbols, ptr } from "bun:ffi";

import type { LoginItemBinding } from "./login-item.ts";

import { cString, symbolAddress } from "./native-symbols.ts";
import { openWindowsLoginItem } from "./windows-login-item-native.ts";

const LIBOBJC = "/usr/lib/libobjc.A.dylib";
const SERVICE_MANAGEMENT =
  "/System/Library/Frameworks/ServiceManagement.framework/ServiceManagement";

const asPointer = (value: Pointer | bigint | null): Pointer | null =>
  typeof value === "bigint" ? null : value;

const openRuntime = () => {
  const objc = dlopen(LIBOBJC, {
    objc_getClass: { args: [FFIType.ptr], returns: FFIType.ptr },
    sel_registerName: { args: [FFIType.ptr], returns: FFIType.ptr },
  });
  const msgSend = symbolAddress("objc_msgSend");
  const send = linkSymbols({
    // (receiver, selector) → NSInteger
    sendInteger: {
      args: [FFIType.ptr, FFIType.ptr],
      ptr: msgSend,
      returns: FFIType.i64,
    },
    // (receiver, selector) → id
    sendObject: {
      args: [FFIType.ptr, FFIType.ptr],
      ptr: msgSend,
      returns: FFIType.ptr,
    },
    // (receiver as a raw address, selector) → id; for an NSError read back
    // from an out-parameter.
    sendObjectAt: {
      args: [FFIType.u64, FFIType.ptr],
      ptr: msgSend,
      returns: FFIType.ptr,
    },
    // (receiver, selector) → void
    sendVoid: {
      args: [FFIType.ptr, FFIType.ptr],
      ptr: msgSend,
      returns: FFIType.void,
    },
    // (receiver, selector, NSError **) → BOOL
    sendWithError: {
      args: [FFIType.ptr, FFIType.ptr, FFIType.ptr],
      ptr: msgSend,
      returns: FFIType.bool,
    },
  });
  const selector = (name: string) =>
    objc.symbols.sel_registerName(cString(name));
  const classNamed = (name: string) =>
    asPointer(objc.symbols.objc_getClass(cString(name)));
  return { classNamed, selector, send };
};

type Runtime = ReturnType<typeof openRuntime>;

const describeError = (runtime: Runtime, error: bigint): string => {
  const { selector, send } = runtime;
  const description =
    error === 0n
      ? null
      : asPointer(
          send.symbols.sendObjectAt(error, selector("localizedDescription"))
        );
  const utf8 = description
    ? asPointer(send.symbols.sendObject(description, selector("UTF8String")))
    : null;
  return utf8 ? new CString(utf8).toString() : "macOS refused the change.";
};

// SMAppService.mainApp registers the bundle this process belongs to, so a dev
// build registers the dev app.
export const createLoginItemBinding = (): LoginItemBinding | null => {
  if (process.platform === "win32") {
    return openWindowsLoginItem();
  }
  if (process.platform !== "darwin") {
    return null;
  }
  try {
    // Loading the framework is what makes SMAppService resolvable by name.
    dlopen(SERVICE_MANAGEMENT, {
      SMLoginItemSetEnabled: {
        args: [FFIType.ptr, FFIType.bool],
        returns: FFIType.bool,
      },
    });
    const runtime = openRuntime();
    const { classNamed, selector, send } = runtime;
    const serviceClass = classNamed("SMAppService");
    const service = serviceClass
      ? asPointer(
          send.symbols.sendObject(serviceClass, selector("mainAppService"))
        )
      : null;
    if (!(serviceClass && service)) {
      return null;
    }
    const withError = (name: string) => (): string | null => {
      const slot = new BigUint64Array(1);
      const done = send.symbols.sendWithError(
        service,
        selector(name),
        ptr(slot)
      );
      if (done) {
        return null;
      }
      return describeError(runtime, slot[0] ?? 0n);
    };
    return {
      openSettings: () =>
        send.symbols.sendVoid(
          serviceClass,
          selector("openSystemSettingsLoginItems")
        ),
      register: withError("registerAndReturnError:"),
      status: () =>
        Number(send.symbols.sendInteger(service, selector("status"))),
      unregister: withError("unregisterAndReturnError:"),
    };
  } catch (error) {
    console.error(`[login-item] unavailable: ${String(error)}`);
    return null;
  }
};
