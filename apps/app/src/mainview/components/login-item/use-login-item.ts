import type { LoginItemStatus } from "@conch/rpc";

import { useCallback, useEffect, useState } from "react";

import { getErrorMessage } from "@/lib/error-message";
import { getLoginItem, openLoginItemSettings, setLoginItem } from "@/lib/ipc";
import { platformCopy } from "@/lib/platform-copy";

export type LoginItemSetting =
  | { status: "loading" }
  | {
      status: "ready";
      item: LoginItemStatus;
      saving: boolean;
      error: string | null;
    }
  | { status: "error"; message: string };

export const approvalNote = (): string =>
  `Allow Conch in ${platformCopy().startupSettings}.`;
export const UNAVAILABLE_NOTE = "Not available in this build of Conch.";

export const isRegistered = (item: LoginItemStatus): boolean =>
  item === "enabled" || item === "requires-approval";

const readSetting = async (): Promise<LoginItemSetting> => {
  try {
    return {
      error: null,
      item: await getLoginItem(),
      saving: false,
      status: "ready",
    };
  } catch (error) {
    return {
      message: getErrorMessage(error, "Settings could not be read."),
      status: "error",
    };
  }
};

export const openLoginItems = async () => {
  try {
    await openLoginItemSettings();
  } catch (error) {
    console.error("[login-item] could not open the startup settings", error);
  }
};

export const useLoginItem = () => {
  const [attempt, setAttempt] = useState(0);
  const [setting, setSetting] = useState<LoginItemSetting>({
    status: "loading",
  });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const next = await readSetting();
      if (!cancelled) {
        setSetting(next);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setSetting({ status: "loading" });
    setAttempt((value) => value + 1);
  }, []);

  const change = useCallback(async (enabled: boolean) => {
    setSetting((current) =>
      current.status === "ready"
        ? { ...current, error: null, saving: true }
        : current
    );
    try {
      const item = await setLoginItem(enabled);
      setSetting({ error: null, item, saving: false, status: "ready" });
    } catch (error) {
      const message = getErrorMessage(error, "The setting could not be saved.");
      setSetting((current) =>
        current.status === "ready"
          ? { ...current, error: message, saving: false }
          : current
      );
    }
  }, []);

  return { change, retry, setting };
};
