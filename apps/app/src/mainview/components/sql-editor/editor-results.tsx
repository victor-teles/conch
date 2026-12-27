import type { KeyboardEvent } from "react";

import { AnimatePresence } from "motion/react";
import { useCallback } from "react";

import { CardTable, shownRowsLabel } from "@/components/ask/card-table";
import { ErrorNotice } from "@/components/ask/error-notice";
import { TableMessage } from "@/components/launcher/schema/table-message";
import { ProgressHairline } from "@/components/motion/progress-hairline";
import { useDelayedVisibility } from "@/hooks/use-delayed-visibility";

import type { RunOutcome, StatementRun } from "./statement-runs";

import { RESULT_PANEL_ID, StatementTab, statementTabId } from "./statement-tab";

const NO_FORMATS = {} as const;

function ResultBody({ outcome }: { outcome: RunOutcome }) {
  switch (outcome.kind) {
    case "rows": {
      return (
        <CardTable formats={NO_FORMATS} layout="fill" result={outcome.result} />
      );
    }
    case "failed": {
      return (
        <ErrorNotice action={null} detail={null} title={outcome.message} />
      );
    }
    case "done": {
      return <TableMessage title={outcome.summary} />;
    }
    default: {
      return null;
    }
  }
}

const metaOf = (outcome: RunOutcome | undefined): string | null => {
  if (outcome?.kind !== "rows") {
    return null;
  }
  const { executionTimeMs } = outcome.result;
  const rows = shownRowsLabel(outcome.result);
  return executionTimeMs > 0
    ? `${rows} · ${Math.round(executionTimeMs)} ms`
    : rows;
};

interface EditorResultsProps {
  runs: readonly StatementRun[];
  shownId: string | null;
  onShow: (id: string) => void;
}

export function EditorResults({ runs, shownId, onShow }: EditorResultsProps) {
  const shown = runs.find((run) => run.id === shownId);
  const waiting = useDelayedVisibility(
    runs.some((run) => run.outcome.kind === "running")
  );
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const step =
        Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
      const next = runs[runs.findIndex((run) => run.id === shownId) + step];
      if (step !== 0 && next) {
        event.preventDefault();
        onShow(next.id);
        document
          .querySelector<HTMLElement>(`#${statementTabId(next.id)}`)
          ?.focus();
      }
    },
    [onShow, runs, shownId]
  );

  return (
    <section
      aria-label="Results"
      className="relative flex min-h-0 basis-[58%] flex-col border-t border-panel-border"
    >
      <AnimatePresence>{waiting ? <ProgressHairline /> : null}</AnimatePresence>
      <div className="flex h-9 shrink-0 items-center gap-2 px-3">
        <div
          aria-label="Statements"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
          onKeyDown={handleKeyDown}
          role="tablist"
        >
          {runs.map((run) => (
            <StatementTab
              key={run.id}
              onShow={onShow}
              run={run}
              selected={run.id === shownId}
            />
          ))}
        </div>
        <p className="shrink-0 type-micro text-panel-muted tabular-nums">
          {metaOf(shown?.outcome)}
        </p>
      </div>
      <div
        aria-labelledby={shown ? statementTabId(shown.id) : undefined}
        className="flex min-h-0 flex-1 flex-col"
        id={RESULT_PANEL_ID}
        role="tabpanel"
      >
        {shown ? <ResultBody key={shown.id} outcome={shown.outcome} /> : null}
      </div>
    </section>
  );
}
