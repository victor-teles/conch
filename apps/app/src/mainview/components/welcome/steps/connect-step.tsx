import type { ConnectedDatabase } from "@/components/welcome/welcome-flow";

import { ConnectChoices } from "@/components/welcome/connect/connect-choices";
import { ConnectFormPanel } from "@/components/welcome/connect/connect-form-panel";
import { ConnectStatus } from "@/components/welcome/connect/connect-status";
import { useWelcomeConnect } from "@/components/welcome/connect/use-welcome-connect";
import { StepHeading } from "@/components/welcome/step-heading";
import { platformCopy } from "@/lib/platform-copy";

interface ConnectStepProps {
  connection: ConnectedDatabase | null;
  onConnected: (database: ConnectedDatabase) => void;
}

export function ConnectStep({ connection, onConnected }: ConnectStepProps) {
  const connect = useWelcomeConnect(onConnected);
  const { attempt, view } = connect;
  const showStatus =
    view.kind === "overview" && (attempt.status !== "none" || connection);
  // A panel swap removes whatever had focus, so the heading takes it back.
  const panel = showStatus ? "status" : "choices";

  return (
    <div className="flex flex-col gap-6">
      <StepHeading
        description={`Paste a connection URL or choose an engine. Your credentials stay on ${platformCopy().thisComputer}.`}
        focusKey={view.kind === "form" ? null : panel}
      >
        Connect your database
      </StepHeading>
      {view.kind === "form" ? (
        <ConnectFormPanel
          editing={view.editing}
          initial={view.initial}
          onBack={connect.handleCloseForm}
          onSaved={connect.handleSaved}
        />
      ) : null}
      {showStatus ? (
        <ConnectStatus
          attempt={attempt}
          connection={connection}
          onChooseAnother={connect.handleChooseAnother}
          onEdit={connect.handleEditFailed}
        />
      ) : null}
      {view.kind !== "form" && !showStatus ? (
        <ConnectChoices
          onAddSample={connect.handleAddSample}
          onChooseEngine={connect.handleChooseEngine}
          onParsed={connect.handleParsed}
          sample={connect.sample}
        />
      ) : null}
    </div>
  );
}
