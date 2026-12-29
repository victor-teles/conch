import type { KeyboardEvent } from "react";

import { useCallback, useRef, useState } from "react";

import type { DatabaseType } from "@/lib/connections";

import { DATABASE_OPTIONS } from "@/components/connection-form/constants";
import { DATABASE_ICON_MAP } from "@/components/icons/database-icons";
import { Pressable } from "@/components/motion/pressable";
import { hasPrimary } from "@/lib/key-press";

const COLUMNS = 4;

const MOVES: Record<string, number> = {
  ArrowDown: COLUMNS,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -COLUMNS,
};

interface EngineButtonProps {
  index: number;
  focusable: boolean;
  register: (index: number, node: HTMLButtonElement | null) => void;
  onChoose: (type: DatabaseType) => void;
  onFocusIndex: (index: number) => void;
}

function EngineButton({
  index,
  focusable,
  register,
  onChoose,
  onFocusIndex,
}: EngineButtonProps) {
  const option = DATABASE_OPTIONS[index];
  const handleClick = useCallback(() => {
    if (option) {
      onChoose(option.value);
    }
  }, [onChoose, option]);
  const handleFocus = useCallback(
    () => onFocusIndex(index),
    [index, onFocusIndex]
  );
  const ref = useCallback(
    (node: HTMLButtonElement | null) => register(index, node),
    [index, register]
  );
  if (!option) {
    return null;
  }
  const Icon = DATABASE_ICON_MAP[option.value];
  return (
    <Pressable
      className="flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-[10px] bg-row-hover/60 px-2 text-center type-meta text-foreground hover:bg-row-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      onClick={handleClick}
      onFocus={handleFocus}
      ref={ref}
      tabIndex={focusable ? 0 : -1}
    >
      <Icon aria-hidden className="size-5 shrink-0" />
      <span className="line-clamp-2">{option.label}</span>
    </Pressable>
  );
}

interface EngineGridProps {
  onChoose: (type: DatabaseType) => void;
}

// One tab stop for the grid; the arrow keys move inside it.
export function EngineGrid({ onChoose }: EngineGridProps) {
  const [focused, setFocused] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const register = useCallback(
    (index: number, node: HTMLButtonElement | null) => {
      buttons.current[index] = node;
    },
    []
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const move = MOVES[event.key];
      if (move === undefined || event.altKey || hasPrimary(event)) {
        return;
      }
      event.preventDefault();
      buttons.current[focused + move]?.focus();
    },
    [focused]
  );

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys move between the engine buttons inside
    <div
      aria-label="Database engines"
      className="grid grid-cols-4 gap-2"
      onKeyDown={handleKeyDown}
      role="group"
    >
      {DATABASE_OPTIONS.map((option, index) => (
        <EngineButton
          focusable={index === focused}
          index={index}
          key={option.value}
          onChoose={onChoose}
          onFocusIndex={setFocused}
          register={register}
        />
      ))}
    </div>
  );
}
