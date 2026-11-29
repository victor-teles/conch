import { describe, expect, it, vi } from "vitest";

import type { LoginItemBinding } from "./login-item.ts";

import { createLoginItemService, loginItemStatusOf } from "./login-item.ts";

const bindingAt = (
  raw: number,
  failure: string | null = null
): LoginItemBinding & { raw: number } => {
  const binding = {
    openSettings: vi.fn(),
    raw,
    register: vi.fn(() => {
      if (!failure) {
        binding.raw = 1;
      }
      return failure;
    }),
    status: () => binding.raw,
    unregister: vi.fn(() => {
      if (!failure) {
        binding.raw = 0;
      }
      return failure;
    }),
  };
  return binding;
};

describe("loginItemStatusOf", () => {
  it.each([
    [0, "disabled"],
    [1, "enabled"],
    [2, "requires-approval"],
    [3, "disabled"],
    [9, "unavailable"],
  ] as const)("maps SMAppServiceStatus %i to %s", (raw, status) => {
    expect(loginItemStatusOf(raw)).toBe(status);
  });
});

describe("createLoginItemService", () => {
  it("turns opening at login on and reads the status back", () => {
    const binding = bindingAt(3);
    const service = createLoginItemService(binding);
    expect(service.status()).toBe("disabled");
    expect(service.setEnabled(true)).toBe("enabled");
    expect(binding.register).toHaveBeenCalledOnce();
  });

  it("turns it off", () => {
    const binding = bindingAt(1);
    expect(createLoginItemService(binding).setEnabled(false)).toBe("disabled");
    expect(binding.unregister).toHaveBeenCalledOnce();
  });

  it("does nothing when the status already matches", () => {
    const binding = bindingAt(1);
    expect(createLoginItemService(binding).setEnabled(true)).toBe("enabled");
    expect(binding.register).not.toHaveBeenCalled();
  });

  it("reports a refusal and leaves the status as it was", () => {
    const binding = bindingAt(0, "Operation not permitted");
    const service = createLoginItemService(binding);
    expect(() => service.setEnabled(true)).toThrow(
      expect.objectContaining({
        code: "LOGIN_ITEM_FAILED",
        message: "Operation not permitted",
      })
    );
    expect(service.status()).toBe("disabled");
  });

  it("keeps a waiting approval when asked to turn on again", () => {
    const binding = bindingAt(2);
    expect(createLoginItemService(binding).setEnabled(true)).toBe(
      "requires-approval"
    );
    expect(binding.register).not.toHaveBeenCalled();
  });

  it("is unavailable without the native binding", () => {
    const service = createLoginItemService(null);
    expect(service.status()).toBe("unavailable");
    expect(() => service.setEnabled(true)).toThrow(
      expect.objectContaining({ code: "LOGIN_ITEM_UNAVAILABLE" })
    );
  });

  it("opens System Settings through the binding", () => {
    const binding = bindingAt(2);
    createLoginItemService(binding).openSettings();
    expect(binding.openSettings).toHaveBeenCalledOnce();
  });
});
