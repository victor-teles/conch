import { CheckCircle2, Loader2, XCircle } from "lucide-react";

import type { ConnectedDatabase } from "@/components/welcome/welcome-flow";

import { Pressable } from "@/components/motion/pressable";
import { Reveal } from "@/components/motion/reveal";

import type { ConnectAttempt } from "./use-welcome-connect";

const LINK =
  "rounded-[6px] type-meta text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const connectedLine = ({ name, latencyMs }: ConnectedDatabase): string =>
  latencyMs === null
    ? `Connected to ${name}`
    : `Connected to ${name} · ${latencyMs} ms`;

interface ConnectStatusProps {
  attempt: ConnectAttempt;
  connection: ConnectedDatabase | null;
  onChooseAnother: () => void;
  onEdit: () => void;
}

export function ConnectStatus({
  attempt,
  connection,
  onChooseAnother,
  onEdit,
}: ConnectStatusProps) {
  if (attempt.status === "connecting") {
    return (
      <p
        className="flex items-center gap-2 type-body text-panel-muted"
        role="status"
      >
        <Loader2
          aria-hidden
          className="size-4 animate-spin motion-reduce:animate-none"
        />
        Connecting to {attempt.name}…
      </p>
    );
  }
  if (attempt.status === "failed") {
    return (
      <Reveal className="flex flex-col gap-2">
        <p
          className="flex items-start gap-2 type-body text-danger-ink"
          role="alert"
        >
          <XCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            Couldn’t connect to {attempt.connection.name}: {attempt.message}
          </span>
        </p>
        <div className="flex gap-4 pl-6">
          <Pressable className={LINK} onClick={onEdit}>
            Edit connection
          </Pressable>
          <Pressable className={LINK} onClick={onChooseAnother}>
            Choose another database
          </Pressable>
        </div>
      </Reveal>
    );
  }
  if (!connection) {
    return null;
  }
  return (
    <Reveal className="flex items-center justify-between gap-4 rounded-[10px] bg-row-hover/60 px-4 py-3">
      <p
        className="flex items-center gap-2 type-body text-foreground"
        role="status"
      >
        <CheckCircle2 aria-hidden className="size-4 text-success-ink" />
        {connectedLine(connection)}
      </p>
      <Pressable className={LINK} onClick={onChooseAnother}>
        Use a different database
      </Pressable>
    </Reveal>
  );
}
