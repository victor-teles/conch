import type { LoginItemStatus } from "@conch/rpc";

import { DbError } from "@conch/core";

// The native side of `SMAppService.mainApp`; errors come back as messages.
export interface LoginItemBinding {
  status(): number;
  register(): string | null;
  unregister(): string | null;
  openSettings(): void;
}

export interface LoginItemService {
  status(): LoginItemStatus;
  setEnabled(enabled: boolean): LoginItemStatus;
  openSettings(): void;
}

// SMAppServiceStatus: notRegistered 0, enabled 1, requiresApproval 2,
// notFound 3. A main app that was never registered reports notFound.
export const loginItemStatusOf = (raw: number): LoginItemStatus => {
  switch (raw) {
    case 0:
    case 3: {
      return "disabled";
    }
    case 1: {
      return "enabled";
    }
    case 2: {
      return "requires-approval";
    }
    default: {
      return "unavailable";
    }
  }
};

const UNAVAILABLE_MESSAGE = "Opening at login isn’t available in this build.";

export const createLoginItemService = (
  binding: LoginItemBinding | null
): LoginItemService => {
  const status = (): LoginItemStatus =>
    binding ? loginItemStatusOf(binding.status()) : "unavailable";
  return {
    openSettings: () => binding?.openSettings(),
    setEnabled: (enabled) => {
      if (!binding) {
        throw new DbError("LOGIN_ITEM_UNAVAILABLE", UNAVAILABLE_MESSAGE);
      }
      const before = status();
      const registered = before === "enabled" || before === "requires-approval";
      if (enabled === registered) {
        return before;
      }
      const failure = enabled ? binding.register() : binding.unregister();
      if (failure) {
        throw new DbError("LOGIN_ITEM_FAILED", failure);
      }
      return status();
    },
    status,
  };
};
