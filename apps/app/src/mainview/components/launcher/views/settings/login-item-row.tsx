import { RotateCwIcon } from "lucide-react";

import type { LoginItemSetting } from "@/components/login-item/use-login-item";

import { OpenLoginItemsButton } from "@/components/login-item/open-login-items-button";
import {
  APPROVAL_NOTE,
  isRegistered,
  UNAVAILABLE_NOTE,
  useLoginItem,
} from "@/components/login-item/use-login-item";
import { Pressable } from "@/components/motion/pressable";
import { Reveal } from "@/components/motion/reveal";
import { SwapText } from "@/components/motion/swap-text";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

import { SettingRow } from "./setting-row";

const LABEL = "Open Conch at login";
const NOTE = "Keeps your hotkey working after a restart.";

const noteOf = (setting: LoginItemSetting): string => {
  if (setting.status !== "ready") {
    return NOTE;
  }
  if (setting.error) {
    return setting.error;
  }
  if (setting.item === "requires-approval") {
    return APPROVAL_NOTE;
  }
  return setting.item === "unavailable" ? UNAVAILABLE_NOTE : NOTE;
};

export function LoginItemRow() {
  const { change, retry, setting } = useLoginItem();
  const failed = setting.status === "ready" && setting.error !== null;

  return (
    <SettingRow
      description={
        <span aria-live="polite" className={cn(failed && "text-danger-ink")}>
          <SwapText value={noteOf(setting)} />
        </span>
      }
      label={LABEL}
    >
      {setting.status === "loading" ? (
        <span
          aria-label="Loading login setting"
          className="size-4 animate-pulse rounded-[4px] bg-kbd motion-reduce:animate-none"
          role="status"
        />
      ) : null}
      {setting.status === "ready" ? (
        <div className="flex items-center gap-3">
          {setting.item === "requires-approval" ? (
            <OpenLoginItemsButton />
          ) : null}
          <Checkbox
            aria-label={LABEL}
            checked={isRegistered(setting.item)}
            disabled={setting.saving || setting.item === "unavailable"}
            onCheckedChange={change}
          />
        </div>
      ) : null}
      {setting.status === "error" ? (
        <Reveal className="flex items-center gap-2">
          <span className="type-meta text-destructive" role="alert">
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
      ) : null}
    </SettingRow>
  );
}
