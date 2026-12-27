import type { ChangeEvent, KeyboardEvent, RefObject } from "react";

import { MAX_TABLE_FILTER } from "@conch/rpc";
import { ChevronLeftIcon, ListFilterIcon } from "lucide-react";
import { useCallback, useState } from "react";

import type { TableTarget } from "@/lib/ipc";

import { ActiveConnectionChip } from "@/components/launcher/connections/active-connection-chip";
import { KeyCombo } from "@/components/launcher/key-combo";
import { Pressable } from "@/components/motion/pressable";

const FILTER_KEYS = ["⌘", "F"] as const;
const EXAMPLE = "Find text, or status = paid";

interface TableRowsHeaderProps {
  id: string;
  target: TableTarget;
  filterRef: RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onFilter: (filter: string) => void;
  onLeaveFilter: () => void;
}

export function TableRowsHeader({
  id,
  target,
  filterRef,
  onBack,
  onFilter,
  onLeaveFilter,
}: TableRowsHeaderProps) {
  const [filter, setFilter] = useState("");
  const handleChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => setFilter(event.target.value),
    []
  );
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.nativeEvent.isComposing) {
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        onFilter(filter);
        onLeaveFilter();
      } else if (event.key === "Escape") {
        event.preventDefault();
        if (filter) {
          setFilter("");
          onFilter("");
        }
        onLeaveFilter();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        onLeaveFilter();
      }
    },
    [filter, onFilter, onLeaveFilter]
  );
  return (
    <header className="flex h-14 shrink-0 items-center gap-2.5 px-3" id={id}>
      <Pressable
        aria-label="Back"
        className="grid size-7 shrink-0 place-items-center rounded-[8px] text-panel-muted hover:bg-row-hover hover:text-foreground"
        onClick={onBack}
      >
        <ChevronLeftIcon aria-hidden className="size-4" />
      </Pressable>
      <ActiveConnectionChip />
      <h1
        className="min-w-0 flex-1 truncate type-title text-foreground"
        title={target.schema ? `${target.schema}.${target.table}` : undefined}
      >
        {target.table}
      </h1>
      <label className="flex h-8 w-72 shrink-0 items-center gap-2 rounded-[9px] bg-row-hover px-2.5 focus-within:ring-2 focus-within:ring-ring/50">
        <ListFilterIcon
          aria-hidden
          className="size-3.5 shrink-0 text-panel-muted"
        />
        <input
          aria-label="Filter rows"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="min-w-0 flex-1 bg-transparent type-meta text-foreground outline-none placeholder:text-panel-muted"
          maxLength={MAX_TABLE_FILTER}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={EXAMPLE}
          ref={filterRef}
          spellCheck={false}
          type="text"
          value={filter}
        />
        <KeyCombo keys={FILTER_KEYS} />
      </label>
    </header>
  );
}
