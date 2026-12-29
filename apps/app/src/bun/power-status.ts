import type { PowerSource } from "./watch-policy.ts";

export const POWER_STATUS_BYTES = 12;
const ON_BATTERY = 0;

// SYSTEM_POWER_STATUS starts with ACLineStatus: 0 battery, 1 mains, 255 unknown.
export const windowsPowerSource = (status: Uint8Array): PowerSource =>
  status[0] === ON_BATTERY ? "battery" : "ac";
