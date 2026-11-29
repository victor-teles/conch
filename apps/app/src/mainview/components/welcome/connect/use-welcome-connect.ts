import { useCallback, useState } from "react";

import type { FormState } from "@/components/connection-form/connection-form-state";
import type { ConnectionsState } from "@/components/launcher/connections/connections-reducer";
import type { ConnectedDatabase } from "@/components/welcome/welcome-flow";
import type { DatabaseConnection, DatabaseType } from "@/lib/connections";

import { INITIAL_STATE } from "@/components/connection-form/connection-form-state";
import { withDatabaseType } from "@/components/connection-form/database-type-state";
import { useConnections } from "@/components/launcher/connections/connections-provider";
import { addSampleConnection } from "@/lib/connections";
import { getErrorMessage } from "@/lib/error-message";

export type ConnectView =
  | { kind: "overview" }
  | { kind: "choose" }
  | {
      kind: "form";
      initial: FormState;
      editing: DatabaseConnection | undefined;
    };

export type SampleState =
  | { status: "idle" }
  | { status: "adding" }
  | { status: "failed"; message: string };

export type ConnectAttempt =
  | { status: "none" }
  | { status: "connecting"; name: string }
  | { status: "failed"; connection: DatabaseConnection; message: string };

const now = () => performance.now();

// The connection's own activity says how the last attempt went; once it is
// the active connection there is nothing left to report.
const attemptOf = (
  state: ConnectionsState,
  attemptId: string | null
): ConnectAttempt => {
  const attempted = state.connections.find((item) => item.id === attemptId);
  if (!attempted || state.activeId === attempted.id) {
    return { status: "none" };
  }
  const activity = state.activity[attempted.id];
  if (activity?.kind === "error") {
    return {
      connection: attempted,
      message: activity.message,
      status: "failed",
    };
  }
  return activity?.kind === "connecting"
    ? { name: attempted.name, status: "connecting" }
    : { status: "none" };
};

export const useWelcomeConnect = (
  onConnected: (database: ConnectedDatabase) => void
) => {
  const { state, saved, activate } = useConnections();
  const [view, setView] = useState<ConnectView>({ kind: "overview" });
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [sample, setSample] = useState<SampleState>({ status: "idle" });

  const connect = useCallback(
    async (connection: DatabaseConnection) => {
      setAttemptId(connection.id);
      setView({ kind: "overview" });
      const started = now();
      await activate(connection);
      onConnected({
        database: connection.database,
        id: connection.id,
        latencyMs: Math.round(now() - started),
        name: connection.name,
        type: connection.type,
      });
    },
    [activate, onConnected]
  );

  const handleSaved = useCallback(
    (connection: DatabaseConnection) => {
      const previous = view.kind === "form" ? view.editing : undefined;
      saved(connection, previous);
      connect(connection);
    },
    [connect, saved, view]
  );

  const addSample = useCallback(async () => {
    setSample({ status: "adding" });
    try {
      const connection = await addSampleConnection();
      saved(connection);
      setSample({ status: "idle" });
      await connect(connection);
    } catch (error) {
      setSample({
        message: getErrorMessage(error, "The sample database wasn't added."),
        status: "failed",
      });
    }
  }, [connect, saved]);

  const attempt = attemptOf(state, attemptId);

  const handleEditFailed = useCallback(() => {
    if (attempt.status === "failed") {
      setView({
        editing: attempt.connection,
        initial: INITIAL_STATE,
        kind: "form",
      });
    }
  }, [attempt]);

  return {
    attempt,
    handleAddSample: addSample,
    handleChooseAnother: () => setView({ kind: "choose" }),
    handleChooseEngine: (type: DatabaseType) =>
      setView({
        editing: undefined,
        initial: withDatabaseType(INITIAL_STATE, type),
        kind: "form",
      }),
    handleCloseForm: () => setView({ kind: "choose" }),
    handleEditFailed,
    handleParsed: (initial: FormState) =>
      setView({ editing: undefined, initial, kind: "form" }),
    handleSaved,
    sample,
    view,
  };
};
