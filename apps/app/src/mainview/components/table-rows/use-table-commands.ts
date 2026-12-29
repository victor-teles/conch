import type { KeyboardEvent, RefObject } from "react";

import { useState } from "react";

import { useArmedConfirm } from "@/hooks/use-armed-confirm";
import { copyText } from "@/lib/clipboard";
import { hasPrimary, primaryKey } from "@/lib/key-press";

import type { EditorExit } from "./cell-editor";
import type { TableActionId } from "./table-actions";
import type { DiscardRequest } from "./table-status";
import type { TableRows } from "./use-table-rows";

import { moveCell, nextCell } from "./grid-cursor";
import { actionForKey, typedCharacter } from "./table-actions";

interface UseTableCommandsOptions {
  rows: TableRows;
  filterRef: RefObject<HTMLInputElement | null>;
  busy: boolean;
  onBack: () => void;
  onOpenMenu: () => void;
  focusGrid: () => void;
}

const isField = (target: EventTarget): boolean =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

// Keys and menu entries run the same commands. Leaving or reloading with
// unsaved changes takes two presses.
export const useTableCommands = ({
  rows,
  filterRef,
  busy,
  onBack,
  onOpenMenu,
  focusGrid,
}: UseTableCommandsOptions) => {
  const { arm, armed, disarm } = useArmedConfirm();
  const [request, setRequest] = useState<DiscardRequest>("leave");
  const { announce, grid, setCell, size, startEdit, textAt, unsaved } = rows;
  const { cursor, editor, setCursor, setEditor } = grid;
  const { page } = rows.state;
  const discard = armed && unsaved > 0 ? request : null;

  const discardThen = (wanted: DiscardRequest, proceed: () => void) => {
    if (unsaved === 0 || discard === wanted) {
      disarm();
      proceed();
      return;
    }
    setRequest(wanted);
    arm();
  };
  const leave = () => discardThen("leave", onBack);

  const copy = async (text: string, done: string) => {
    if (await copyText(text)) {
      announce(done);
    }
  };
  const rowJson = () =>
    JSON.stringify(
      Object.fromEntries(
        (page?.columns ?? []).map(({ name }, column) => [
          name,
          textAt({ column, row: cursor.row }) ?? null,
        ])
      ),
      null,
      2
    );

  const perform = (id: TableActionId) => {
    const commands: Record<TableActionId, () => void> = {
      "add-row": rows.addRow,
      "copy-row": () => copy(rowJson(), "Copied row"),
      "copy-value": () => copy(textAt(cursor) ?? "", "Copied value"),
      edit: () => startEdit(cursor),
      filter: () => filterRef.current?.select(),
      "next-page": () => rows.nextPage?.(),
      "previous-page": () => rows.previousPage?.(),
      reload: () => discardThen("reload", rows.reload),
      save: () => rows.save(),
      "set-null": rows.setNull,
      "toggle-delete": rows.toggleDelete,
      undo: rows.undo,
    };
    commands[id]();
  };

  const commit = (value: string | null, exit: EditorExit) => {
    if (!editor) {
      return;
    }
    const next = value === null ? undefined : setCell(editor.cell, value);
    setEditor(null);
    if (exit === "stay") {
      return;
    }
    focusGrid();
    if (exit === "save") {
      rows.save(next);
    } else if (exit === "down") {
      setCursor(
        moveCell(editor.cell, { key: "ArrowDown", metaKey: false }, size) ??
          editor.cell
      );
    } else {
      setCursor(nextCell(editor.cell, exit === "next" ? 1 : -1, size));
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || busy) {
      return;
    }
    if (primaryKey(event) === "k") {
      event.preventDefault();
      onOpenMenu();
      return;
    }
    const action = actionForKey(event);
    if (isField(event.target)) {
      if (action === "filter" || action === "save") {
        event.preventDefault();
        perform(action);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      leave();
      return;
    }
    if (event.target instanceof HTMLButtonElement && !hasPrimary(event)) {
      return;
    }
    if (action) {
      event.preventDefault();
      perform(action);
      return;
    }
    const moved = moveCell(cursor, event, size);
    if (moved) {
      event.preventDefault();
      setCursor(moved);
      return;
    }
    const typed = typedCharacter(event);
    if (typed) {
      event.preventDefault();
      startEdit(cursor, typed);
    }
  };

  return { commit, discard, handleKeyDown, leave, perform };
};
