import type { EditorTransaction } from "@/lib/ipc";

import { KeyCombo } from "@/components/launcher/key-combo";
import { Pressable } from "@/components/motion/pressable";
import { Reveal } from "@/components/motion/reveal";

import { transactionSummary } from "./editor-status";

const COMMIT_KEYS = ["⌘", "S"] as const;
const BUTTON =
  "flex h-7 shrink-0 items-center gap-2 rounded-[7px] px-2.5 type-meta text-foreground disabled:opacity-50";

interface TransactionBarProps {
  transaction: EditorTransaction;
  disabled: boolean;
  onCommit: () => void;
  onRollBack: () => void;
}

export function TransactionBar({
  transaction,
  disabled,
  onCommit,
  onRollBack,
}: TransactionBarProps) {
  return (
    <Reveal className="px-3 pb-2">
      <div
        aria-label="Open transaction"
        className="flex items-center gap-3 rounded-[10px] border border-warning-ink/30 bg-warning-ink/[0.07] py-1.5 pr-1.5 pl-3"
        role="group"
      >
        <span
          aria-hidden
          className="size-1.5 shrink-0 rounded-full bg-warning-ink"
        />
        <p aria-live="polite" className="min-w-0 flex-1 truncate type-body">
          <strong className="font-medium text-warning-ink">
            Transaction open
          </strong>
          <span className="text-panel-muted">
            {" "}
            · {transactionSummary(transaction)}
          </span>
        </p>
        <Pressable
          className={`${BUTTON} hover:bg-row-hover`}
          disabled={disabled}
          onClick={onRollBack}
        >
          Roll Back
        </Pressable>
        <Pressable
          className={`${BUTTON} bg-row-hover hover:bg-row-active`}
          disabled={disabled}
          onClick={onCommit}
        >
          Commit…
          <KeyCombo keys={COMMIT_KEYS} />
        </Pressable>
      </div>
    </Reveal>
  );
}
