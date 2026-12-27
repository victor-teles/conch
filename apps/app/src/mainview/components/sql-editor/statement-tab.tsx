import { useCallback } from "react";

import { cn } from "@/lib/utils";

import type { StatementRun } from "./statement-runs";

import { runLabel } from "./statement-runs";

export const RESULT_PANEL_ID = "sql-editor-result";

export const statementTabId = (id: string): string => `sql-editor-run-${id}`;

interface StatementTabProps {
  run: StatementRun;
  selected: boolean;
  onShow: (id: string) => void;
}

export function StatementTab({ run, selected, onShow }: StatementTabProps) {
  const { id, outcome, sql } = run;
  const handleClick = useCallback(() => onShow(id), [id, onShow]);
  return (
    <button
      aria-controls={RESULT_PANEL_ID}
      aria-selected={selected}
      className={cn(
        "h-6 shrink-0 rounded-[7px] px-2 type-meta outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        selected
          ? "bg-row-active text-foreground"
          : "text-panel-muted hover:bg-row-hover",
        outcome.kind === "failed" && "text-danger-ink"
      )}
      id={statementTabId(id)}
      onClick={handleClick}
      role="tab"
      tabIndex={selected ? 0 : -1}
      title={sql}
      type="button"
    >
      {runLabel(run)}
    </button>
  );
}
