import { ArrowLeftIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import type { FormState } from "@/components/connection-form/connection-form-state";
import type { DatabaseConnection } from "@/lib/connections";

import { ConnectionForm } from "@/components/connection-form";
import { Pressable } from "@/components/motion/pressable";

// Setup keeps no draft: leaving the form unsaved leaves nothing behind.
const keepNoDraft = (): undefined => undefined;

interface ConnectFormPanelProps {
  initial: FormState;
  editing: DatabaseConnection | undefined;
  onBack: () => void;
  onSaved: (connection: DatabaseConnection) => void;
}

export function ConnectFormPanel({
  initial,
  editing,
  onBack,
  onSaved,
}: ConnectFormPanelProps) {
  const panel = useRef<HTMLDivElement>(null);

  // The engine button that opened the form is gone; start at its first field.
  useEffect(() => {
    panel.current?.querySelector("input")?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-4" ref={panel}>
      <Pressable
        className="flex w-fit items-center gap-1.5 rounded-[6px] type-meta text-panel-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onClick={onBack}
      >
        <ArrowLeftIcon aria-hidden className="size-3.5" />
        Back to engines
      </Pressable>
      <ConnectionForm
        connection={editing}
        draft={{ initial, onLeave: keepNoDraft }}
        onSuccess={onSaved}
      />
    </div>
  );
}
