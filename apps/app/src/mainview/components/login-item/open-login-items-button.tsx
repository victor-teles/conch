import { ArrowUpRightIcon } from "lucide-react";

import { Pressable } from "@/components/motion/pressable";
import { platformCopy } from "@/lib/platform-copy";

import { openLoginItems } from "./use-login-item";

export function OpenLoginItemsButton() {
  return (
    <Pressable
      className="flex h-7 shrink-0 items-center gap-1 rounded-[8px] bg-row-hover px-2.5 type-meta text-foreground hover:bg-row-active focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onClick={openLoginItems}
    >
      {platformCopy().startupSettingsButton}
      <ArrowUpRightIcon aria-hidden className="size-3" />
    </Pressable>
  );
}
