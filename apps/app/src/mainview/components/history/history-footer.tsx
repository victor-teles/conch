import type { FooterHint } from "@/components/launcher/launcher-footer";
import type { RecentAsk } from "@/lib/ipc";

import { LauncherFooter } from "@/components/launcher/launcher-footer";

import type { HistoryTarget } from "./history-actions";

import { isTypedSql } from "./history-actions";
import { HistoryStatus } from "./history-status";

const HINTS: FooterHint[] = [
  { keys: ["⌘", "K"], label: "Actions" },
  { keys: ["⌘", "C"], label: "Copy SQL" },
];

const actionLabelFor = (
  selected: RecentAsk,
  target: HistoryTarget | null
): string | null => {
  if (!target) {
    return null;
  }
  if (isTypedSql(selected)) {
    return target.fallback ? null : "Edit";
  }
  return target.fallback ? `Ask on ${target.fallback.name}` : "Ask again";
};

interface HistoryFooterProps {
  selected: RecentAsk | null;
  target: HistoryTarget | null;
  status: { failure: string | null; message: string | null };
}

export function HistoryFooter({
  selected,
  target,
  status,
}: HistoryFooterProps) {
  const needsConnection = selected !== null && !target;
  return (
    <LauncherFooter
      actionLabel={selected ? actionLabelFor(selected, target) : null}
      hints={selected ? HINTS : []}
      status={
        <HistoryStatus
          failure={status.failure}
          hint={needsConnection ? "Add a connection to ask again" : null}
          message={status.message}
        />
      }
    />
  );
}
