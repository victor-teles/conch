import { DEFAULT_LAUNCHER_HOTKEY } from "@conch/rpc";
import { useCallback } from "react";

import { KeyCombo } from "@/components/launcher/key-combo";
import { Pressable } from "@/components/motion/pressable";
import { formatAccelerator } from "@/lib/format-accelerator";
import { cn } from "@/lib/utils";

import type { HotkeyChangeHandler, RecorderState } from "./use-hotkey-recorder";

import { useHotkeyRecorder } from "./use-hotkey-recorder";

type RecorderVariant = "settings" | "welcome";

interface HotkeyRecorderProps {
  value: string;
  onChange: HotkeyChangeHandler;
  variant: RecorderVariant;
}

const PROMPT = "Press the keys you want";
const DEFAULT_KEYS = formatAccelerator(DEFAULT_LAUNCHER_HOTKEY).join("");

const BUTTON: Record<RecorderVariant, string> = {
  settings: "min-h-8 rounded-[8px] px-1.5",
  welcome: "min-h-16 rounded-[14px] px-2",
};

const keysShown = (state: RecorderState, value: string): string[] => {
  if (state.status === "recording") {
    return state.held.map((name) => formatAccelerator(name).join(""));
  }
  return formatAccelerator(
    state.status === "saving" ? state.accelerator : value
  );
};

interface RecorderNoteProps {
  state: RecorderState;
  canReset: boolean;
  onReset: () => void;
}

function RecorderNote({ state, canReset, onReset }: RecorderNoteProps) {
  if (state.status === "error") {
    return (
      <span className="type-meta text-danger-ink" role="alert">
        {state.message}
      </span>
    );
  }
  if (state.status === "recording") {
    return <span className="type-meta text-panel-muted">Esc cancels.</span>;
  }
  if (!canReset) {
    return null;
  }
  return (
    <button
      className="rounded-[4px] type-meta text-panel-muted underline-offset-2 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
      disabled={state.status === "saving"}
      onClick={onReset}
      type="button"
    >
      Reset to {DEFAULT_KEYS}
    </button>
  );
}

export function HotkeyRecorder({
  value,
  onChange,
  variant,
}: HotkeyRecorderProps) {
  const { handleBlur, handleToggle, save, state } = useHotkeyRecorder(onChange);
  const recording = state.status === "recording";
  const keys = keysShown(state, value);
  const handleReset = useCallback(() => save(DEFAULT_LAUNCHER_HOTKEY), [save]);
  const size = variant === "welcome" ? "large" : "default";

  return (
    <div
      className={cn(
        "flex flex-col gap-1.5",
        variant === "settings" ? "items-end" : "items-start"
      )}
    >
      <Pressable
        aria-label={
          recording
            ? `${PROMPT}. Esc cancels.`
            : `Hotkey ${formatAccelerator(value).join(" ")}. Press to change it.`
        }
        aria-pressed={recording}
        className={cn(
          "flex items-center justify-center hover:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60",
          BUTTON[variant],
          recording && "bg-row-hover ring-2 ring-ring"
        )}
        disabled={state.status === "saving"}
        onBlur={handleBlur}
        onClick={handleToggle}
      >
        {recording && keys.length === 0 ? (
          <span
            className={cn(
              "px-2 text-panel-muted",
              variant === "welcome" ? "type-body" : "type-meta"
            )}
          >
            {PROMPT}
          </span>
        ) : (
          <KeyCombo keys={keys} size={size} />
        )}
      </Pressable>
      <div className={variant === "welcome" ? "min-h-4" : "empty:hidden"}>
        <RecorderNote
          canReset={value !== DEFAULT_LAUNCHER_HOTKEY}
          onReset={handleReset}
          state={state}
        />
      </div>
    </div>
  );
}
