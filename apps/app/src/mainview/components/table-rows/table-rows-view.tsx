import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { FooterHint } from "@/components/launcher/launcher-footer";
import type { TableTarget } from "@/lib/ipc";

import { ActionSheetLayer } from "@/components/actions/action-sheet-layer";
import { ActionsMenu } from "@/components/launcher/actions/actions-menu";
import { LauncherFooter } from "@/components/launcher/launcher-footer";
import { useLeaveGuard } from "@/components/launcher/leave-guard";

import type { TableAction } from "./table-actions";
import type { TableRows } from "./use-table-rows";

import { rowStatus } from "./row-edits";
import { tableActions } from "./table-actions";
import { TableRowsBody } from "./table-rows-body";
import { TableRowsHeader } from "./table-rows-header";
import { tableStatus } from "./table-status";
import { useTableCommands } from "./use-table-commands";
import { useTableRows } from "./use-table-rows";

const HEADER_ID = "table-rows-header";
const FRAME = { height: "var(--panel-max-height)" } as const;
const ACTIONS_HINT: FooterHint = { keys: ["⌘", "K"], label: "Actions" };
const NEXT_HINT: FooterHint = { keys: ["⌘", "]"], label: "Next page" };

const footerFor = ({ nextPage, state, unsaved }: TableRows) => {
  if (unsaved > 0) {
    return { hints: [ACTIONS_HINT], keys: ["⌘", "S"], label: "Save" };
  }
  const editable = state.page && state.page.editing.state !== "unavailable";
  return {
    hints: nextPage ? [NEXT_HINT, ACTIONS_HINT] : [ACTIONS_HINT],
    keys: ["↩"],
    label: editable ? "Edit" : null,
  };
};

interface TableRowsViewProps {
  target: TableTarget;
  onBack: () => void;
}

export function TableRowsView({ target, onBack }: TableRowsViewProps) {
  const rows = useTableRows(target);
  const {
    filterBy: handleFilter,
    grid,
    size,
    startEdit,
    state,
    unsaved,
  } = rows;
  const [menuOpen, setMenuOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLTableElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const focusGrid = useCallback(
    () => (gridRef.current ?? panelRef.current)?.focus(),
    []
  );
  const commands = useTableCommands({
    busy: menuOpen || rows.actionRun.state.phase !== "idle",
    filterRef,
    focusGrid,
    onBack,
    onOpenMenu: () => setMenuOpen(true),
    rows,
  });
  const { commit: handleCommit, leave: handleBack, perform } = commands;
  useLeaveGuard(unsaved > 0, handleBack);

  const hasPage = state.page !== null;
  useEffect(() => {
    if (document.activeElement !== filterRef.current) {
      focusGrid();
    }
  }, [focusGrid, hasPage]);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    focusGrid();
  }, [focusGrid]);
  const handleAction = useCallback(
    (action: TableAction) => {
      closeMenu();
      perform(action.id);
    },
    [closeMenu, perform]
  );
  const footer = footerFor(rows);

  return (
    <div
      aria-label={target.table}
      className="flex min-h-0 flex-col outline-none"
      onKeyDown={commands.handleKeyDown}
      ref={panelRef}
      role="group"
      style={FRAME}
      tabIndex={-1}
    >
      <TableRowsHeader
        filterRef={filterRef}
        id={HEADER_ID}
        onBack={handleBack}
        onFilter={handleFilter}
        onLeaveFilter={focusGrid}
        target={target}
      />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <TableRowsBody
          gridRef={gridRef}
          onCommit={handleCommit}
          onEdit={startEdit}
          rows={rows}
          table={target.table}
        />
        <AnimatePresence>
          {menuOpen ? (
            <ActionsMenu
              actions={tableActions({
                editable: state.page?.editing.state !== "unavailable",
                hasNext: rows.nextPage !== null,
                hasPrevious: rows.previousPage !== null,
                hasRow: size.rows > 0,
                rowDeleted:
                  rowStatus(grid.edits, grid.cursor.row) === "deleted",
                unsaved,
              })}
              anchorId={HEADER_ID}
              armedId={null}
              onClose={closeMenu}
              onRun={handleAction}
              title={target.table}
            />
          ) : null}
        </AnimatePresence>
        <ActionSheetLayer onClosed={focusGrid} run={rows.actionRun} />
      </div>
      <LauncherFooter
        actionKeys={footer.keys}
        actionLabel={footer.label}
        hints={footer.hints}
        status={
          <span aria-live="polite" className="truncate">
            {tableStatus({
              discard: commands.discard,
              notice: rows.notice,
              state,
              unsaved,
            })}
          </span>
        }
      />
    </div>
  );
}
