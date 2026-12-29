import { BellIcon, EyeIcon, GaugeIcon } from "lucide-react";

import type { Watch } from "@/lib/ipc";

import { platformCopy } from "@/lib/platform-copy";

export type WatchGlyphKind = "alert" | "menuBar" | "watch";

export const glyphKindOf = (
  watch: Pick<Watch, "alert" | "menuBar">
): WatchGlyphKind => {
  if (watch.menuBar) {
    return "menuBar";
  }
  return watch.alert ? "alert" : "watch";
};

const ICONS = { alert: BellIcon, menuBar: GaugeIcon, watch: EyeIcon };

const labelOf = (kind: WatchGlyphKind): string => {
  if (kind === "menuBar") {
    return `Shown in the ${platformCopy().tray}`;
  }
  return kind === "alert" ? "Has an alert" : "Watched";
};

export function WatchGlyph({ kind }: { kind: WatchGlyphKind }) {
  const Icon = ICONS[kind];
  return (
    <Icon
      aria-label={labelOf(kind)}
      className="size-3 shrink-0 text-panel-muted"
      role="img"
    />
  );
}
