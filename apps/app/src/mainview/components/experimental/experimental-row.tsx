import { RotateCwIcon } from "lucide-react";

import { SettingRow } from "@/components/launcher/views/settings/setting-row";
import { Pressable } from "@/components/motion/pressable";
import { Reveal } from "@/components/motion/reveal";
import { SwapText } from "@/components/motion/swap-text";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

import { useExperimental } from "./experimental-provider";

const LABEL = "Apps, write actions and sources";
const NOTE =
  "Small tools you describe, buttons that change data, and widgets that read MCP servers or HTTP APIs. These change between releases.";

export function ExperimentalRow() {
  const { retry, set, state } = useExperimental();
  const saveError = state.status === "ready" ? state.error : null;

  return (
    <SettingRow
      description={
        <span aria-live="polite" className={cn(saveError && "text-danger-ink")}>
          <SwapText value={saveError ?? NOTE} />
        </span>
      }
      label={LABEL}
    >
      {state.status === "loading" ? (
        <span
          aria-label="Loading experimental setting"
          className="size-4 animate-pulse rounded-[4px] bg-kbd motion-reduce:animate-none"
          role="status"
        />
      ) : null}
      {state.status === "ready" ? (
        <Checkbox
          aria-label={LABEL}
          checked={state.enabled}
          disabled={state.saving}
          onCheckedChange={set}
        />
      ) : null}
      {state.status === "error" ? (
        <Reveal className="flex items-center gap-2">
          <span className="type-meta text-destructive" role="alert">
            {state.message}
          </span>
          <Pressable
            className="flex h-7 items-center gap-1.5 rounded-[8px] bg-row-hover px-2.5 type-meta text-foreground"
            onClick={retry}
          >
            <RotateCwIcon aria-hidden className="size-3" />
            Retry
          </Pressable>
        </Reveal>
      ) : null}
    </SettingRow>
  );
}
