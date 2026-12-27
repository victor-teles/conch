import { MAX_ROW_CHANGES, TABLE_PAGE_ROWS } from "@conch/rpc";

import type { TableTarget } from "@/lib/ipc";

import { useActionRun } from "@/components/actions/use-action-run";
import { useFlashMessage } from "@/hooks/use-flash-message";
import { getErrorMessage } from "@/lib/error-message";
import { prepareRowChanges, setWriteActionsAllowed } from "@/lib/ipc";

import type { EditState } from "./row-edits";
import type { PageRequest } from "./use-table-page";

import { changeCount, changesOf, rowCountOf } from "./row-edits";
import { TOP_LEFT, useGridState } from "./use-grid-state";
import { useRowEditing } from "./use-row-editing";
import { useTablePage } from "./use-table-page";

const NOTICE_MS = 3200;

// Everything the table view does: pages, changes, and the review that saves
// them.
export const useTableRows = (target: TableTarget) => {
  const { connectionId } = target;
  const grid = useGridState();
  const { edits, setCursor } = grid;
  const { flash: announce, message: notice } = useFlashMessage(NOTICE_MS);
  const { allowEditing, load, state } = useTablePage(target, grid.reset);
  const { page, request, status } = state;
  const actionRun = useActionRun(announce);
  const { close, confirm, run } = actionRun;
  const unsaved = changeCount(edits);

  // The first change on a connection asks to turn changes on.
  const turnChangesOn = async (): Promise<boolean> => {
    try {
      const { allowed } = await setWriteActionsAllowed(
        "connection",
        connectionId,
        true
      );
      if (allowed) {
        allowEditing();
      } else {
        announce("Changes stay off for this connection.");
      }
      return allowed;
    } catch (error) {
      announce(getErrorMessage(error, "The setting could not be changed."));
      return false;
    }
  };

  // Runs straight away when changes are on: the first typed letter has to open
  // the cell before the next one lands.
  const whenAllowed = async (change: () => void): Promise<void> => {
    if (!page || status !== "ready") {
      return;
    }
    const { editing: access } = page;
    if (access.state === "unavailable") {
      announce(access.reason);
    } else if (access.state === "ready" || (await turnChangesOn())) {
      change();
    }
  };

  const editing = useRowEditing({ announce, grid, page, whenAllowed });

  const save = (from: EditState = edits) => {
    const count = changeCount(from);
    if (!page || count === 0) {
      announce("There is nothing to save.");
      return;
    }
    if (count > MAX_ROW_CHANGES) {
      announce(`Save at most ${MAX_ROW_CHANGES} rows at a time.`);
      return;
    }
    run("Save changes", () => prepareRowChanges(page.pageId, changesOf(from)));
  };

  // A save that worked needs no second look: the sheet leaves and the rows
  // come back as the database now holds them.
  const handleConfirm = async () => {
    const outcome = await confirm();
    if (outcome?.ok) {
      close();
      announce(outcome.summary);
      await load(request);
    }
    return outcome;
  };

  const goTo = (next: Partial<PageRequest>) => {
    if (unsaved > 0) {
      announce("Save or undo your changes first.");
      return;
    }
    setCursor(TOP_LEFT);
    load({ ...request, ...next });
  };

  return {
    ...editing,
    actionRun: { ...actionRun, confirm: handleConfirm },
    announce,
    filterBy: (filter: string) => {
      if (filter !== request.filter) {
        goTo({ filter, offset: 0 });
      }
    },
    grid,
    nextPage: page?.hasMore
      ? () => goTo({ offset: request.offset + TABLE_PAGE_ROWS })
      : null,
    notice,
    previousPage:
      request.offset > 0
        ? () => goTo({ offset: Math.max(0, request.offset - TABLE_PAGE_ROWS) })
        : null,
    reload: () => load(request),
    save,
    size: { columns: page?.columns.length ?? 0, rows: rowCountOf(edits) },
    state,
    unsaved,
  };
};

export type TableRows = ReturnType<typeof useTableRows>;
