import { RotateCwIcon } from "lucide-react";

import { HotkeyRecorder } from "@/components/hotkey-recorder/hotkey-recorder";
import { KeyCombo } from "@/components/launcher/key-combo";
import { useLauncherHotkeySetting } from "@/components/launcher/views/settings/use-launcher-hotkey-setting";
import { Pressable } from "@/components/motion/pressable";
import { Reveal } from "@/components/motion/reveal";
import { formatAccelerator } from "@/lib/format-accelerator";

interface HotkeyKeycapsProps {
  mode: "show" | "record";
}

export function HotkeyKeycaps({ mode }: HotkeyKeycapsProps) {
  const { change, retry, setting } = useLauncherHotkeySetting();

  if (setting.status === "loading") {
    return (
      <span
        aria-label="Loading hotkey"
        className="h-12 w-40 animate-pulse rounded-[10px] bg-kbd motion-reduce:animate-none"
        role="status"
      />
    );
  }
  if (setting.status === "error") {
    return (
      <Reveal className="flex items-center gap-2">
        <span className="type-meta text-danger-ink" role="alert">
          {setting.message}
        </span>
        <Pressable
          className="flex h-7 items-center gap-1.5 rounded-[8px] bg-row-hover px-2.5 type-meta text-foreground"
          onClick={retry}
        >
          <RotateCwIcon aria-hidden className="size-3" />
          Retry
        </Pressable>
      </Reveal>
    );
  }
  return (
    <Reveal>
      {mode === "record" ? (
        <HotkeyRecorder
          onChange={change}
          value={setting.accelerator}
          variant="welcome"
        />
      ) : (
        <KeyCombo keys={formatAccelerator(setting.accelerator)} size="large" />
      )}
    </Reveal>
  );
}
