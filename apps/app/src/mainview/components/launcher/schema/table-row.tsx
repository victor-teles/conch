import { EyeIcon, TableIcon } from "lucide-react";

import { LauncherRow } from "@/components/launcher/launcher-row";

import type { CatalogTable } from "./table-search";

import { sizeLabel } from "./table-summary";

interface TableRowProps {
  entry: CatalogTable;
  selected: boolean;
  describedBy?: string;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
}

export function TableRow({
  entry,
  selected,
  describedBy,
  onHover,
  onRun,
}: TableRowProps) {
  const Icon = entry.type === "view" ? EyeIcon : TableIcon;
  return (
    <LauncherRow
      describedBy={describedBy}
      id={entry.id}
      onHover={onHover}
      onRun={onRun}
      selected={selected}
    >
      <Icon
        aria-hidden
        className="relative size-3.5 shrink-0 text-panel-muted"
      />
      <span className="relative flex min-w-0 flex-1 flex-col">
        <span className="truncate font-mono text-[12px] text-foreground">
          {entry.table.name}
        </span>
        <span className="truncate type-micro text-panel-muted">
          {entry.schema} · {sizeLabel(entry)}
        </span>
      </span>
    </LauncherRow>
  );
}
