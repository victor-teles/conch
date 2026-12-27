import type { MouseEvent, RefObject } from "react";

import { KeyRoundIcon } from "lucide-react";
import { useCallback, useEffect, useId, useMemo } from "react";

import type { TablePage } from "@/lib/ipc";

import { isNumericValues } from "@/lib/card-data";
import { cn } from "@/lib/utils";

import type { EditorExit } from "./cell-editor";
import type { GridCell } from "./grid-cursor";
import type { GridColumn } from "./table-grid-row";
import type { GridState } from "./use-grid-state";

import { CellEditor } from "./cell-editor";
import { editsOfRow, rowCountOf, rowStatus } from "./row-edits";
import { gridCellId, TableGridRow } from "./table-grid-row";

// The line is a shadow: borders of a collapsed table scroll away under a
// sticky header.
const HEADER_CELL =
  "bg-(--panel-solid) shadow-[inset_0_-1px_0_var(--panel-border)] backdrop-blur-xl";

const cellAt = (target: EventTarget): GridCell | null => {
  const cell =
    target instanceof Element
      ? target.closest<HTMLElement>("td[data-row]")
      : null;
  return cell
    ? { column: Number(cell.dataset.column), row: Number(cell.dataset.row) }
    : null;
};

const gridColumns = (page: TablePage): GridColumn[] =>
  page.columns.map((column, index) => ({
    ...column,
    numeric: isNumericValues(
      { name: column.name, typeName: column.dataType },
      page.rows.map((row) => row[index])
    ),
  }));

interface TableGridProps {
  label: string;
  page: TablePage;
  grid: GridState;
  gridRef: RefObject<HTMLTableElement | null>;
  onEdit: (cell: GridCell) => void;
  onCommit: (value: string | null, exit: EditorExit) => void;
}

export function TableGrid({
  label,
  page,
  grid,
  gridRef,
  onEdit,
  onCommit,
}: TableGridProps) {
  const gridId = useId();
  const { cursor, editor, edits, setCursor, setEditor } = grid;
  const columns = useMemo(() => gridColumns(page), [page]);
  const rowCount = rowCountOf(edits);
  const activeId = gridCellId(gridId, cursor.row, cursor.column);

  useEffect(() => {
    document
      .querySelector(`#${CSS.escape(activeId)}`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId]);

  const handleCancel = useCallback(() => {
    setEditor(null);
    gridRef.current?.focus();
  }, [gridRef, setEditor]);
  const handleMouseDown = useCallback(
    (event: MouseEvent) => {
      const cell = cellAt(event.target);
      if (cell && !(event.target instanceof HTMLTextAreaElement)) {
        setCursor(cell);
      }
    },
    [setCursor]
  );
  const handleDoubleClick = useCallback(
    (event: MouseEvent) => {
      const cell = cellAt(event.target);
      if (cell && !(event.target instanceof HTMLTextAreaElement)) {
        onEdit(cell);
      }
    },
    [onEdit]
  );

  const openEditor = editor
    ? {
        column: editor.cell.column,
        field: (
          <CellEditor
            key={`${editor.cell.row}-${editor.cell.column}`}
            label={`Edit ${columns[editor.cell.column]?.name ?? "cell"}`}
            onCancel={handleCancel}
            onCommit={onCommit}
            text={editor.text}
            typed={editor.typed}
          />
        ),
      }
    : null;

  return (
    <table
      aria-activedescendant={rowCount > 0 ? activeId : undefined}
      aria-colcount={columns.length + 1}
      aria-label={label}
      aria-rowcount={-1}
      className="group min-w-full border-collapse type-meta tabular-nums outline-none"
      onDoubleClick={handleDoubleClick}
      onMouseDown={handleMouseDown}
      ref={gridRef}
      role="grid"
      tabIndex={0}
    >
      <thead className="sticky top-0 z-20">
        <tr>
          <td className={HEADER_CELL} />
          {columns.map((column) => (
            <th
              className={cn(
                HEADER_CELL,
                "h-8 px-2 font-medium whitespace-nowrap text-panel-muted",
                column.numeric ? "text-right" : "text-left"
              )}
              key={column.name}
              scope="col"
              title={`${column.name} · ${column.dataType}`}
            >
              {column.isKey ? (
                <KeyRoundIcon
                  aria-label="key"
                  role="img"
                  className="mr-0.5 inline size-3 align-[-1px] text-primary"
                />
              ) : null}{" "}
              {column.name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rowCount }, (_, rowIndex) => {
          const added = edits.present.added[rowIndex - edits.loaded];
          return (
            <TableGridRow
              activeColumn={cursor.row === rowIndex ? cursor.column : null}
              columns={columns}
              editor={editor?.cell.row === rowIndex ? openEditor : null}
              edits={editsOfRow(edits, rowIndex)}
              gridId={gridId}
              key={added ? `added-${added.id}` : `row-${rowIndex}`}
              row={page.rows[rowIndex] ?? null}
              rowIndex={rowIndex}
              status={rowStatus(edits, rowIndex)}
            />
          );
        })}
      </tbody>
    </table>
  );
}
