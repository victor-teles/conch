import type { FormState } from "@/components/connection-form/connection-form-state";
import type { DatabaseType } from "@/lib/connections";

import { Pressable } from "@/components/motion/pressable";

import type { SampleState } from "./use-welcome-connect";

import { ConnectionUrlField } from "./connection-url-field";
import { EngineGrid } from "./engine-grid";

interface ConnectChoicesProps {
  sample: SampleState;
  onAddSample: () => void;
  onChooseEngine: (type: DatabaseType) => void;
  onParsed: (form: FormState) => void;
}

export function ConnectChoices({
  sample,
  onAddSample,
  onChooseEngine,
  onParsed,
}: ConnectChoicesProps) {
  return (
    <div className="flex flex-col gap-4">
      <ConnectionUrlField onParsed={onParsed} />
      <div className="flex flex-col gap-2">
        <span className="type-meta text-panel-muted">Or choose an engine</span>
        <EngineGrid onChoose={onChooseEngine} />
      </div>
      <div className="flex items-center gap-3">
        <Pressable
          className="w-fit rounded-[6px] type-meta text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
          disabled={sample.status === "adding"}
          onClick={onAddSample}
        >
          {sample.status === "adding"
            ? "Adding the sample database…"
            : "Try the sample database instead"}
        </Pressable>
        {sample.status === "failed" ? (
          <span className="type-meta text-danger-ink" role="alert">
            {sample.message}
          </span>
        ) : null}
      </div>
    </div>
  );
}
