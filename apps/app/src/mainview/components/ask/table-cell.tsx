import { cn } from "@/lib/utils";

const TRUNCATES_FROM = 32;

interface TableCellProps {
  text: string | null;
  numeric: boolean;
}

export function TableCell({ text, numeric }: TableCellProps) {
  return (
    <td
      className={cn(
        "max-w-64 truncate px-2 py-1",
        text === null ? "text-panel-muted" : "text-foreground",
        numeric && "text-right"
      )}
      title={text && text.length >= TRUNCATES_FROM ? text : undefined}
    >
      {text ?? "NULL"}
    </td>
  );
}
