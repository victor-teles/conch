import type { ChangeEvent, KeyboardEvent } from "react";

import { useCallback, useEffect, useRef, useState } from "react";

import { primaryKey } from "@/lib/key-press";

import { keepLineBreaks } from "./cell-text";

const MAX_LINES = 8;

export type EditorExit = "stay" | "down" | "next" | "previous" | "save";

interface CellEditorProps {
  label: string;
  text: string;
  typed: boolean;
  onCommit: (value: string | null, exit: EditorExit) => void;
  onCancel: () => void;
}

const exitFor = (event: KeyboardEvent): EditorExit | null => {
  if (event.key === "Tab") {
    return event.shiftKey ? "previous" : "next";
  }
  if (primaryKey(event) === "s") {
    return "save";
  }
  // ⇧↵ and ⌥↵ add a line.
  return event.key === "Enter" && !event.shiftKey && !event.altKey
    ? "down"
    : null;
};

// Commits null when nothing was typed, so opening a cell and leaving it never
// turns NULL into empty text.
export function CellEditor({
  label,
  text,
  typed,
  onCommit,
  onCancel,
}: CellEditorProps) {
  const [value, setValue] = useState(text);
  const touched = useRef(typed);
  const finished = useRef(false);
  const fieldRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const field = fieldRef.current;
    field?.focus();
    if (touched.current) {
      field?.setSelectionRange(field.value.length, field.value.length);
    } else {
      field?.select();
    }
  }, []);

  const commit = useCallback(
    (exit: EditorExit) => {
      if (finished.current) {
        return;
      }
      finished.current = true;
      onCommit(touched.current ? keepLineBreaks(text, value) : null, exit);
    },
    [onCommit, text, value]
  );

  const handleChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      touched.current = true;
      setValue(event.target.value);
    },
    []
  );
  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.nativeEvent.isComposing) {
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        finished.current = true;
        onCancel();
        return;
      }
      const exit = exitFor(event);
      if (exit) {
        event.preventDefault();
        commit(exit);
      }
    },
    [commit, onCancel]
  );
  const handleBlur = useCallback(() => commit("stay"), [commit]);

  return (
    <textarea
      aria-label={label}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      className="absolute top-0 left-0 z-10 block w-72 min-w-full resize-none rounded-[6px] bg-(--panel-solid) px-2 py-1 type-meta leading-5 text-foreground tabular-nums shadow-lg ring-2 ring-primary backdrop-blur-xl outline-none"
      onBlur={handleBlur}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      ref={fieldRef}
      rows={Math.min(MAX_LINES, value.split("\n").length)}
      spellCheck={false}
      value={value}
    />
  );
}
