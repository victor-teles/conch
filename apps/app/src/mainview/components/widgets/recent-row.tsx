import { HistoryIcon, SquareTerminalIcon } from "lucide-react";

import type { RecentAsk } from "@/lib/ipc";

import { LauncherRow } from "@/components/launcher/launcher-row";
import { RowTrailing } from "@/components/launcher/row-trailing";
import { cn } from "@/lib/utils";

interface RecentRowProps {
  id: string;
  ask: RecentAsk;
  connectionName: string | null;
  selected: boolean;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
}

export function RecentRow({
  id,
  ask,
  connectionName,
  selected,
  onHover,
  onRun,
}: RecentRowProps) {
  const typed = ask.origin === "sql";
  const RowIcon = typed ? SquareTerminalIcon : HistoryIcon;
  return (
    <LauncherRow id={id} onHover={onHover} onRun={onRun} selected={selected}>
      <span className="relative grid size-6 place-items-center rounded-[7px] bg-row-hover text-panel-muted">
        <RowIcon aria-hidden className="size-3.5" />
      </span>
      <span className="relative flex min-w-0 flex-1 items-baseline gap-2">
        <span
          className={cn(
            "truncate",
            typed ? "font-mono text-[13px]" : "type-body",
            "text-foreground"
          )}
        >
          {ask.prompt}
        </span>
        <span className="truncate type-meta text-panel-muted">
          {ask.spec.title}
        </span>
      </span>
      {connectionName ? (
        <RowTrailing kind="Recent">{connectionName}</RowTrailing>
      ) : null}
    </LauncherRow>
  );
}
