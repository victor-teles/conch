import type { ReactNode } from "react";

import { memo } from "react";

import type { TableColumn } from "@/lib/ipc";

import { cn } from "@/lib/utils";

import type { CellText } from "./cell-text";
import type { RowStatus, RowValues } from "./row-edits";

import { cellText, shownText } from "./cell-text";

export interface GridColumn extends TableColumn {
  numeric: boolean;
}

export const gridCellId = (gridId: string, row: number, column: number) =>
  `${gridId}-${row}-${column}`;

const MARKS: Record<RowStatus, { sign: string; label: string } | null> = {
  added: { label: "New row", sign: "+" },
  clean: null,
  deleted: { label: "Will be deleted", sign: "−" },
  edited: { label: "Edited", sign: "•" },
};

const ROW_TONES: Record<RowStatus, string> = {
  added: "bg-success-ink/10",
  clean: "hover:bg-row-hover",
  deleted: "bg-danger-ink/10 line-through decoration-danger-ink",
  edited: "",
};

function CellValue({ text }: { text: CellText }) {
  if (text === undefined) {
    return <span className="text-panel-muted italic">default</span>;
  }
  return text === null ? (
    <span className="text-panel-muted">NULL</span>
  ) : (
    shownText(text)
  );
}

export interface OpenEditor {
  column: number;
  field: ReactNode;
}

interface TableGridRowProps {
  gridId: string;
  rowIndex: number;
  columns: readonly GridColumn[];
  row: readonly unknown[] | null;
  edits: RowValues | null;
  status: RowStatus;
  activeColumn: number | null;
  editor: OpenEditor | null;
}

// Memoised on plain values: moving the cursor redraws two rows, not a page.
export const TableGridRow = memo(function TableGridRow({
  gridId,
  rowIndex,
  columns,
  row,
  edits,
  status,
  activeColumn,
  editor,
}: TableGridRowProps) {
  const mark = MARKS[status];
  return (
    <tr aria-rowindex={rowIndex + 2} className={ROW_TONES[status]}>
      <td className="w-5 min-w-5 text-center text-panel-muted no-underline">
        {mark ? (
          <>
            <span aria-hidden>{mark.sign}</span>
            <span className="sr-only">{mark.label}</span>
          </>
        ) : null}
      </td>
      {columns.map((column, index) => {
        const active = index === activeColumn;
        const edited =
          status === "edited" && edits?.[column.name] !== undefined;
        return (
          <td
            aria-readonly={!column.isEditable || undefined}
            aria-selected={active}
            className={cn(
              "relative h-7 max-w-64 cursor-default px-2 whitespace-nowrap text-foreground",
              editor?.column !== index && "truncate",
              column.numeric && "text-right",
              edited && "bg-warning-ink/15",
              active &&
                "rounded-[4px] outline-2 -outline-offset-2 outline-primary/50 group-focus:outline-primary"
            )}
            data-column={index}
            data-row={rowIndex}
            id={gridCellId(gridId, rowIndex, index)}
            key={column.name}
          >
            <CellValue text={cellText(row, index, column.name, edits)} />
            {editor?.column === index ? editor.field : null}
          </td>
        );
      })}
    </tr>
  );
});
