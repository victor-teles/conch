import { useCallback, useReducer, useState } from "react";

import type { TablePage } from "@/lib/ipc";

import type { GridCell } from "./grid-cursor";
import type { EditEvent, EditState } from "./row-edits";

import { clampCell } from "./grid-cursor";
import { editReducer, emptyEdits, rowCountOf } from "./row-edits";

export const TOP_LEFT: GridCell = { column: 0, row: 0 };

export interface CellEditor {
  cell: GridCell;
  text: string;
  typed: boolean;
}

// The cursor, the open cell and the changes made on top of the loaded page.
export const useGridState = () => {
  const [edits, dispatch] = useReducer(editReducer, 0, emptyEdits);
  const [cursor, setCursor] = useState(TOP_LEFT);
  const [editor, setEditor] = useState<CellEditor | null>(null);

  const reset = useCallback((page: TablePage) => {
    dispatch({ loaded: page.rows.length, type: "reset" });
    setEditor(null);
    setCursor((cell) =>
      clampCell(cell, {
        columns: page.columns.length,
        rows: Math.max(1, page.rows.length),
      })
    );
  }, []);

  // Hands back the result, so a caller can save what it just changed.
  const apply = (event: EditEvent): EditState => {
    const next = editReducer(edits, event);
    dispatch(event);
    return next;
  };

  const keepCursorIn = (next: EditState) =>
    setCursor((cell) => ({
      ...cell,
      row: Math.min(cell.row, Math.max(0, rowCountOf(next) - 1)),
    }));

  return {
    apply,
    cursor,
    editor,
    edits,
    keepCursorIn,
    reset,
    setCursor,
    setEditor,
  };
};

export type GridState = ReturnType<typeof useGridState>;
