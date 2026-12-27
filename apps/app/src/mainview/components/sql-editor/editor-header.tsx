import { ChevronLeftIcon } from "lucide-react";

import type { DatabaseConnection } from "@/lib/connections";

import { ActiveConnectionChip } from "@/components/launcher/connections/active-connection-chip";
import { Pressable } from "@/components/motion/pressable";

interface EditorHeaderProps {
  id: string;
  connection: DatabaseConnection;
  onBack: () => void;
}

export function EditorHeader({ id, connection, onBack }: EditorHeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2.5 px-3" id={id}>
      <Pressable
        aria-label="Back"
        className="grid size-7 shrink-0 place-items-center rounded-[8px] text-panel-muted hover:bg-row-hover hover:text-foreground"
        onClick={onBack}
      >
        <ChevronLeftIcon aria-hidden className="size-4" />
      </Pressable>
      <ActiveConnectionChip target={connection} />
      <h1 className="min-w-0 flex-1 truncate type-title text-foreground">
        SQL Editor
      </h1>
    </header>
  );
}
