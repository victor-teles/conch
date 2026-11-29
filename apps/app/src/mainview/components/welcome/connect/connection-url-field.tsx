import type { ChangeEvent, ClipboardEvent, FormEvent } from "react";

import { useCallback, useId, useState } from "react";

import type { FormState } from "@/components/connection-form/connection-form-state";

import { INITIAL_STATE } from "@/components/connection-form/connection-form-state";
import { parseConnectionUrl } from "@/components/connection-form/parse-connection-url";
import { withConnectionUrl } from "@/components/connection-form/tls-state";
import { Input } from "@/components/ui/input";

const NOT_A_URL = "That isn't a connection URL Conch can read.";

const formFromUrl = (text: string): FormState | null => {
  const parsed = parseConnectionUrl(text.trim());
  return parsed ? withConnectionUrl(INITIAL_STATE, parsed) : null;
};

interface ConnectionUrlFieldProps {
  onParsed: (form: FormState) => void;
}

export function ConnectionUrlField({ onParsed }: ConnectionUrlFieldProps) {
  const id = useId();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLInputElement>) => {
      const form = formFromUrl(event.clipboardData.getData("text"));
      if (form) {
        event.preventDefault();
        onParsed(form);
      }
    },
    [onParsed]
  );

  const handleChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setText(event.target.value);
    setProblem(null);
  }, []);

  const handleSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      if (!text.trim()) {
        return;
      }
      const form = formFromUrl(text);
      if (form) {
        onParsed(form);
        return;
      }
      setProblem(NOT_A_URL);
    },
    [onParsed, text]
  );

  return (
    <form className="grid gap-1.5" onSubmit={handleSubmit}>
      <label className="type-meta text-panel-muted" htmlFor={id}>
        Connection URL
      </label>
      <Input
        aria-describedby={problem ? `${id}-problem` : undefined}
        autoComplete="off"
        className="h-10 font-mono text-[13px]"
        id={id}
        onChange={handleChange}
        onPaste={handlePaste}
        placeholder="postgres://user:password@host:5432/database"
        spellCheck={false}
        value={text}
      />
      <p
        className="min-h-4 type-meta text-danger-ink"
        id={`${id}-problem`}
        role="status"
      >
        {problem}
      </p>
    </form>
  );
}
