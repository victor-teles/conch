import type { KeyboardEvent } from "react";

import { CornerDownLeftIcon } from "lucide-react";
import { useCallback } from "react";

import { Pressable } from "@/components/motion/pressable";
import { cn } from "@/lib/utils";

import type { FirstTries } from "./use-first-tries";

const ROW =
  "group flex h-10 w-full items-center justify-between gap-3 rounded-[10px] bg-row-hover/40 px-3.5 text-left type-body text-foreground hover:bg-row-hover focus-visible:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50";

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

const isCommand = (prompt: string) =>
  prompt.startsWith(">") || prompt.startsWith("#");

const moveFocus = (event: KeyboardEvent<HTMLUListElement>) => {
  const step = STEPS[event.key];
  const current = document.activeElement;
  if (step === undefined || !(current instanceof HTMLButtonElement)) {
    return;
  }
  const rows = [...event.currentTarget.querySelectorAll("button")];
  const next = rows[rows.indexOf(current) + step];
  if (next) {
    event.preventDefault();
    next.focus();
  }
};

interface FirstTryRowProps {
  prompt: string;
  disabled: boolean;
  onTry: (prompt: string) => void;
}

function FirstTryRow({ prompt, disabled, onTry }: FirstTryRowProps) {
  const handleClick = useCallback(() => onTry(prompt), [onTry, prompt]);
  return (
    <li>
      <Pressable className={ROW} disabled={disabled} onClick={handleClick}>
        <span
          className={cn(
            "truncate",
            isCommand(prompt) && "font-mono text-[12.5px]"
          )}
        >
          {prompt}
        </span>
        <CornerDownLeftIcon
          aria-hidden
          className="size-3.5 shrink-0 text-panel-muted opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
        />
      </Pressable>
    </li>
  );
}

interface FirstTryListProps {
  tries: FirstTries;
  disabled: boolean;
  onTry: (prompt: string) => void;
}

export function FirstTryList({ tries, disabled, onTry }: FirstTryListProps) {
  if (tries.status === "loading") {
    return (
      <div
        aria-label="Loading suggestions"
        className="flex flex-col gap-1"
        role="status"
      >
        {[0, 1, 2].map((row) => (
          <span
            className="h-10 animate-pulse rounded-[10px] bg-row-hover/50 motion-reduce:animate-none"
            key={row}
          />
        ))}
      </div>
    );
  }
  if (tries.prompts.length === 0) {
    return null;
  }
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- ↑/↓ move between the rows inside
    <ul
      aria-label="Try first"
      className="flex flex-col gap-1"
      onKeyDown={moveFocus}
    >
      {tries.prompts.map((prompt) => (
        <FirstTryRow
          disabled={disabled}
          key={prompt}
          onTry={onTry}
          prompt={prompt}
        />
      ))}
    </ul>
  );
}
