import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { keyLabels } from "@/lib/key-labels";
import { cn } from "@/lib/utils";

const LARGE_KEY =
  "h-12 min-w-12 rounded-[10px] px-3 font-sans text-[20px] font-medium text-foreground";

interface KeyComboProps {
  keys: readonly string[];
  className?: string;
  size?: "default" | "large";
}

export function KeyCombo({ keys, className, size = "default" }: KeyComboProps) {
  const labels = keyLabels(keys);
  return (
    <KbdGroup
      aria-label={labels.join(" ")}
      className={cn(size === "large" && "gap-1.5", className)}
    >
      {labels.map((label) => (
        <Kbd className={size === "large" ? LARGE_KEY : undefined} key={label}>
          {label}
        </Kbd>
      ))}
    </KbdGroup>
  );
}
