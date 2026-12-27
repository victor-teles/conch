import type { CardResult } from "@conch/rpc";

import { formatCell, formatContextFor, rowsPhrase } from "@conch/rpc";

import type { CardSpec } from "@/lib/ipc";

import { RowHighlight } from "@/components/actions/row-highlight";
import { useSelectableRows } from "@/components/actions/use-selectable-rows";
import { isNumericValues } from "@/lib/card-data";
import { segmentOfRow } from "@/lib/drill";
import { cn } from "@/lib/utils";

import { TableCell } from "./table-cell";
import { useRowDrill } from "./use-row-drill";

export const TABLE_ROW_LIMIT = 200;

interface CardTableProps {
  result: CardResult;
  formats: CardSpec["formats"];
  columns?: readonly string[];
  // A card keeps its own height; "fill" takes the room its parent has.
  layout?: "card" | "fill";
}

const countFormat = new Intl.NumberFormat("en-US");

const summaryOf = (result: CardResult, shown: number): string | null => {
  if (shown >= result.rowCount && !result.isTruncated) {
    return null;
  }
  const total = `${countFormat.format(result.rowCount)}${result.isTruncated ? "+" : ""}`;
  return `Showing ${countFormat.format(shown)} of ${total}`;
};

export const shownRowsLabel = (result: CardResult): string => {
  const shown = Math.min(result.rows.length, TABLE_ROW_LIMIT);
  return summaryOf(result, shown) ?? rowsPhrase(shown);
};

export function CardTable({
  result,
  formats,
  columns,
  layout = "card",
}: CardTableProps) {
  const shapes = result.columns
    .map((column, index) => {
      const values = result.rows.map((row) => row[index]);
      return {
        context: formatContextFor(values),
        format: formats[column.name],
        index,
        name: column.name,
        numeric: isNumericValues(column, values),
      };
    })
    .filter((shape) => !columns || columns.includes(shape.name));
  const rows = result.rows.slice(0, TABLE_ROW_LIMIT);
  const drill = useRowDrill((index) => segmentOfRow(result, index, columns));
  const selectable = useSelectableRows(rows.length);
  const fills = layout === "fill";
  const summary = fills ? null : summaryOf(result, rows.length);

  return (
    <div className={fills ? "flex min-h-0 flex-1 flex-col" : "px-2 pb-2"}>
      <div
        className={cn(
          selectable && "relative",
          fills
            ? "min-h-0 flex-1 launcher-body overflow-auto px-2"
            : "max-h-[248px] overflow-auto rounded-[8px]"
        )}
        ref={selectable?.containerRef}
      >
        {selectable && selectable.selected !== null ? (
          <RowHighlight
            containerRef={selectable.containerRef}
            rowIndex={selectable.selected}
          />
        ) : null}
        <table
          aria-label={selectable ? "Result rows" : undefined}
          className={cn(
            "w-full border-collapse type-meta tabular-nums",
            selectable && "relative z-[1]"
          )}
          role={selectable ? "grid" : undefined}
        >
          <thead className="sticky top-0 bg-(--panel-solid)">
            <tr>
              {shapes.map((shape) => (
                <th
                  className={cn(
                    "border-b border-panel-border px-2 py-1.5 font-medium text-panel-muted",
                    shape.numeric ? "text-right" : "text-left"
                  )}
                  key={shape.index}
                  scope="col"
                >
                  {shape.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr
                className={cn(
                  "hover:bg-row-hover",
                  drill &&
                    "cursor-pointer outline-none focus-visible:bg-row-active active:opacity-85",
                  selectable &&
                    "cursor-default outline-none focus-visible:ring-1 focus-visible:ring-primary/60 focus-visible:ring-inset"
                )}
                // Result rows have no identity; their order is the query's.
                // oxlint-disable-next-line react/no-array-index-key
                key={rowIndex}
                {...drill?.rowProps(rowIndex)}
                {...(drill ? null : selectable?.rowProps(rowIndex))}
              >
                {shapes.map((shape) => (
                  <TableCell
                    key={shape.index}
                    numeric={shape.numeric}
                    text={formatCell(
                      row[shape.index],
                      shape.format,
                      shape.context
                    )}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {summary ? (
        <p className="px-2 pt-2 type-micro text-panel-muted">{summary}</p>
      ) : null}
    </div>
  );
}
