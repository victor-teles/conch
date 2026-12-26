import { SAMPLE_CONNECTION_ID } from "@conch/rpc";
import { useEffect, useState } from "react";

import type { SchemaInfo } from "@/lib/ipc";

import { isSqlDatabase } from "@/lib/connections";
import { peekSchema } from "@/lib/ipc";

import type { ConnectedDatabase } from "./welcome-flow";

import { firstCommands, firstQuestions } from "./first-question";

export type FirstTries =
  | { status: "loading" }
  | { status: "ready"; prompts: string[] };

const NONE: FirstTries = { prompts: [], status: "ready" };

const canAsk = (connection: ConnectedDatabase, aiReady: boolean): boolean =>
  aiReady || connection.id === SAMPLE_CONNECTION_ID;

const triesFrom = (
  connection: ConnectedDatabase,
  schema: SchemaInfo | null,
  aiReady: boolean
): FirstTries => ({
  prompts: canAsk(connection, aiReady)
    ? firstQuestions(connection.id, schema)
    : firstCommands(schema, { sql: isSqlDatabase(connection.type) }),
  status: "ready",
});

// A schema that can't be read still leaves the generic suggestions.
const readSchema = async (connectionId: string): Promise<SchemaInfo | null> => {
  try {
    const { schema } = await peekSchema(connectionId);
    return schema;
  } catch (error) {
    console.error("[welcome] could not read the schema", error);
    return null;
  }
};

export const useFirstTries = (
  connection: ConnectedDatabase | null,
  aiReady: boolean
): FirstTries => {
  const [loaded, setLoaded] = useState<{
    id: string;
    schema: SchemaInfo | null;
  } | null>(null);
  const connectionId = connection?.id ?? null;

  useEffect(() => {
    if (connectionId === null) {
      return;
    }
    let cancelled = false;
    const load = async () => {
      const schema = await readSchema(connectionId);
      if (!cancelled) {
        setLoaded({ id: connectionId, schema });
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [connectionId]);

  if (!connection) {
    return NONE;
  }
  if (loaded?.id !== connection.id) {
    return { status: "loading" };
  }
  return triesFrom(connection, loaded.schema, aiReady);
};
