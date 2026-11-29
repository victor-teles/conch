import type { ActiveConnection, ThemeSettings } from "@conch/rpc";

import { getConfig, saveConfig } from "@conch/core";
import { DEFAULT_CLIPBOARD_LOOKUPS, DEFAULT_LAUNCHER_HOTKEY } from "@conch/rpc";
import { z } from "zod";

export const readLauncherHotkey = async (): Promise<string> => {
  try {
    const config = await getConfig();
    return config.launcherHotkey ?? DEFAULT_LAUNCHER_HOTKEY;
  } catch (error) {
    console.error(
      "[launcher] could not read config; using the default hotkey",
      error
    );
    return DEFAULT_LAUNCHER_HOTKEY;
  }
};

export const writeLauncherHotkey = async (
  accelerator: string
): Promise<void> => {
  const next = z.string().trim().min(1).max(64).parse(accelerator);
  const config = await getConfig();
  await saveConfig({ ...config, launcherHotkey: next });
};

const activeConnectionSchema = z
  .object({
    connectionId: z.string().min(1).max(200),
    database: z.string().max(500).nullable(),
  })
  .nullable();

export const readActiveConnection =
  async (): Promise<ActiveConnection | null> => {
    const config = await getConfig();
    return config.activeConnection ?? null;
  };

export const writeActiveConnection = async (
  active: ActiveConnection | null
): Promise<void> => {
  const next = activeConnectionSchema.parse(active);
  const config = await getConfig();
  await saveConfig({ ...config, activeConnection: next });
};

export const readClipboardLookups = async (): Promise<boolean> => {
  const config = await getConfig();
  return config.clipboardLookups ?? DEFAULT_CLIPBOARD_LOOKUPS;
};

export const writeClipboardLookups = async (
  enabled: boolean
): Promise<boolean> => {
  const next = z.boolean().parse(enabled);
  const config = await getConfig();
  await saveConfig({ ...config, clipboardLookups: next });
  return next;
};

export interface ExperimentalTraces {
  miniApps: () => Promise<readonly unknown[]>;
  actions: () => Promise<readonly unknown[]>;
  mcpServers: () => Promise<readonly unknown[]>;
  httpEndpoints: () => Promise<readonly unknown[]>;
  widgets: () => Promise<readonly { source: { kind: string } }[]>;
}

export const hasExperimentalData = async (
  traces: ExperimentalTraces
): Promise<boolean> => {
  const [apps, actions, servers, endpoints, widgets] = await Promise.all([
    traces.miniApps(),
    traces.actions(),
    traces.mcpServers(),
    traces.httpEndpoints(),
    traces.widgets(),
  ]);
  return (
    apps.length > 0 ||
    actions.length > 0 ||
    servers.length > 0 ||
    endpoints.length > 0 ||
    widgets.some((widget) => widget.source.kind !== "sql")
  );
};

// Decided once: anyone who already made an app, action or source keeps
// seeing those features after updating, with no step of their own.
export const readExperimental = async (
  priorUse: () => Promise<boolean>
): Promise<boolean> => {
  const config = await getConfig();
  if (typeof config.experimental === "boolean") {
    return config.experimental;
  }
  const enabled = await priorUse();
  await saveConfig({ ...(await getConfig()), experimental: enabled });
  return enabled;
};

export const writeExperimental = async (enabled: boolean): Promise<boolean> => {
  const next = z.boolean().parse(enabled);
  const config = await getConfig();
  await saveConfig({ ...config, experimental: next });
  return next;
};

export const readWatchingPaused = async (): Promise<boolean> => {
  const config = await getConfig();
  return config.watchingPaused ?? false;
};

export const writeWatchingPaused = async (paused: boolean): Promise<void> => {
  const next = z.boolean().parse(paused);
  const config = await getConfig();
  await saveConfig({ ...config, watchingPaused: next });
};

export const readThemeSettings = async (): Promise<unknown> => {
  const config = await getConfig();
  return config.theme;
};

export const writeThemeSettings = async (
  settings: ThemeSettings
): Promise<void> => {
  const config = await getConfig();
  await saveConfig({ ...config, theme: settings });
};
