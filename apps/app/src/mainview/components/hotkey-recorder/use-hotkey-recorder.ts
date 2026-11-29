import type { SetLauncherHotkeyResult } from "@conch/rpc";

import { useCallback, useEffect, useEffectEvent, useState } from "react";

import { pauseLauncherHotkey } from "@/lib/ipc";

import { heldModifiers, recordKeys } from "./recorded-keys";

export type RecorderState =
  | { status: "idle" }
  | { status: "recording"; held: string[] }
  | { status: "saving"; accelerator: string }
  | { status: "error"; message: string };

export type HotkeyChangeHandler = (
  accelerator: string
) => Promise<SetLauncherHotkeyResult>;

export const UNSUPPORTED_KEY_MESSAGE =
  "Conch can’t use that key. Try a letter, a number, Space or an F-key.";

const IDLE: RecorderState = { status: "idle" };

const hasModifier = (event: KeyboardEvent) =>
  event.ctrlKey || event.altKey || event.metaKey;

const setPaused = async (paused: boolean) => {
  try {
    await pauseLauncherHotkey(paused);
  } catch (error) {
    console.error("[hotkey] could not pause the hotkey", error);
  }
};

export const useHotkeyRecorder = (onChange: HotkeyChangeHandler) => {
  const [state, setState] = useState<RecorderState>(IDLE);
  const recording = state.status === "recording";

  const save = useCallback(
    async (accelerator: string) => {
      setState({ accelerator, status: "saving" });
      const result = await onChange(accelerator);
      setState(result.ok ? IDLE : { message: result.message, status: "error" });
    },
    [onChange]
  );

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    // Tab still moves focus, which ends recording.
    if (event.key === "Tab" && !hasModifier(event)) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "keyup") {
      const held = heldModifiers(event);
      setState((current) =>
        current.status === "recording" ? { held, status: "recording" } : current
      );
      return;
    }
    if (event.repeat) {
      return;
    }
    if (event.key === "Escape" && !(hasModifier(event) || event.shiftKey)) {
      setState(IDLE);
      return;
    }
    const keys = recordKeys(event);
    if (keys.kind === "held") {
      setState({ held: keys.modifiers, status: "recording" });
    } else if (keys.kind === "unsupported") {
      setState({ message: UNSUPPORTED_KEY_MESSAGE, status: "error" });
    } else {
      save(keys.accelerator);
    }
  });

  // Capture runs before every window's own shortcuts, so the keys being
  // recorded never also act. The hotkey sleeps for exactly this long.
  useEffect(() => {
    if (!recording) {
      return;
    }
    const stop = () => setState(IDLE);
    window.addEventListener("keydown", handleKey, true);
    window.addEventListener("keyup", handleKey, true);
    window.addEventListener("blur", stop);
    setPaused(true);
    return () => {
      window.removeEventListener("keydown", handleKey, true);
      window.removeEventListener("keyup", handleKey, true);
      window.removeEventListener("blur", stop);
      setPaused(false);
    };
  }, [recording]);

  const handleToggle = useCallback(() => {
    setState((current) =>
      current.status === "recording" ? IDLE : { held: [], status: "recording" }
    );
  }, []);

  const handleBlur = useCallback(() => {
    setState((current) => (current.status === "recording" ? IDLE : current));
  }, []);

  return { handleBlur, handleToggle, save, state };
};
