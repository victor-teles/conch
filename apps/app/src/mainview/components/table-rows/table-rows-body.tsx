import type { ReactNode, RefObject } from "react";

import { AnimatePresence } from "motion/react";
import { useRef } from "react";

import { ErrorNotice } from "@/components/ask/error-notice";
import { TableListSkeleton } from "@/components/launcher/schema/table-detail-skeleton";
import { TableMessage } from "@/components/launcher/schema/table-message";
import { useScrollEdges } from "@/components/launcher/use-scroll-edges";
import { ProgressHairline } from "@/components/motion/progress-hairline";
import { useDelayedVisibility } from "@/hooks/use-delayed-visibility";

import type { EditorExit } from "./cell-editor";
import type { GridCell } from "./grid-cursor";
import type { TableRows } from "./use-table-rows";

import { TableGrid } from "./table-grid";

function TableScrollArea({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { atEnd } = useScrollEdges(ref);
  return (
    <div
      className="min-h-0 flex-1 scroll-pt-8 launcher-body overflow-auto scroll-fade"
      data-fade-end={atEnd ? undefined : ""}
      ref={ref}
    >
      {children}
    </div>
  );
}

interface TableRowsBodyProps {
  table: string;
  rows: TableRows;
  gridRef: RefObject<HTMLTableElement | null>;
  onEdit: (cell: GridCell) => void;
  onCommit: (value: string | null, exit: EditorExit) => void;
}

export function TableRowsBody({
  table,
  rows,
  gridRef,
  onEdit,
  onCommit,
}: TableRowsBodyProps) {
  const { grid, reload, size, state } = rows;
  const { error, page, request, status } = state;
  const waiting = useDelayedVisibility(status === "loading");
  if (status === "error") {
    return (
      <ErrorNotice
        action={{ label: "Try again", onRun: reload }}
        detail={null}
        title={error ?? "The rows could not be loaded."}
      />
    );
  }
  if (!page) {
    return waiting ? (
      <div aria-label="Loading rows" role="status">
        <TableListSkeleton />
      </div>
    ) : null;
  }
  return (
    <>
      <AnimatePresence>{waiting ? <ProgressHairline /> : null}</AnimatePresence>
      <TableScrollArea>
        <TableGrid
          grid={grid}
          gridRef={gridRef}
          label={`Rows of ${table}`}
          onCommit={onCommit}
          onEdit={onEdit}
          page={page}
        />
        {size.rows === 0 ? (
          <div className="h-40">
            <TableMessage
              detail={
                request.filter ? "Change the filter to see more." : undefined
              }
              title={
                request.filter
                  ? `No rows match “${request.filter}”.`
                  : `${table} is empty.`
              }
            />
          </div>
        ) : null}
      </TableScrollArea>
    </>
  );
}
