import type { TableColumn, TablePage } from "@/lib/ipc";

import { keyText } from "@/lib/key-labels";

import type { CellText } from "./cell-text";
import type { GridCell } from "./grid-cursor";
import type { EditState } from "./row-edits";
import type { GridState } from "./use-grid-state";

import { cellText, loadedText } from "./cell-text";
import { editsOfRow, rowCountOf, rowStatus } from "./row-edits";

interface UseRowEditingOptions {
  grid: GridState;
  page: TablePage | null;
  announce: (text: string) => void;
  whenAllowed: (change: () => void) => Promise<void>;
}

// Every way to change a row. Nothing here reaches the database: changes pile
// up on the grid until they are saved together.
export const useRowEditing = ({
  grid,
  page,
  announce,
  whenAllowed,
}: UseRowEditingOptions) => {
  const { apply, cursor, edits, keepCursorIn, setCursor, setEditor } = grid;
  const columns = page?.columns ?? [];

  const textAt = ({ row, column }: GridCell): CellText =>
    cellText(
      page?.rows[row] ?? null,
      column,
      columns[column]?.name ?? "",
      editsOfRow(edits, row)
    );

  const setCell = (cell: GridCell, value: string | null): EditState => {
    const column = columns[cell.column];
    return column
      ? apply({
          column: column.name,
          original: loadedText(page?.rows[cell.row]?.[cell.column]),
          row: cell.row,
          type: "set",
          value,
        })
      : edits;
  };

  const columnToEdit = (cell: GridCell): TableColumn | null => {
    const column = columns[cell.column];
    if (!column || cell.row >= rowCountOf(edits)) {
      return null;
    }
    if (!column.isEditable) {
      announce(`${column.name} can't be edited here.`);
      return null;
    }
    if (rowStatus(edits, cell.row) === "deleted") {
      announce(keyText("This row will be deleted. Press ⌘⌫ to keep it."));
      return null;
    }
    return column;
  };

  const startEdit = (cell: GridCell, typed: string | null = null) =>
    whenAllowed(() => {
      if (columnToEdit(cell)) {
        setCursor(cell);
        setEditor({
          cell,
          text: typed ?? textAt(cell) ?? "",
          typed: typed !== null,
        });
      }
    });

  const setNull = () =>
    whenAllowed(() => {
      const column = columnToEdit(cursor);
      if (column?.isNullable) {
        setCell(cursor, null);
      } else if (column) {
        announce(`${column.name} can't be NULL.`);
      }
    });

  const toggleDelete = () =>
    whenAllowed(() => {
      if (cursor.row < rowCountOf(edits)) {
        keepCursorIn(apply({ row: cursor.row, type: "toggle-delete" }));
      }
    });

  const addRow = () =>
    whenAllowed(() => {
      const next = apply({ type: "add" });
      setCursor({ column: 0, row: rowCountOf(next) - 1 });
    });

  const undo = () => keepCursorIn(apply({ type: "undo" }));

  return { addRow, setCell, setNull, startEdit, textAt, toggleDelete, undo };
};
