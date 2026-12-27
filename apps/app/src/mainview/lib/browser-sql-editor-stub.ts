import type { TabularResult } from "@conch/core/client";
import type {
  ActionOutcome,
  ActionPreview,
  AskParams,
  EditorOutcome,
  EditorStatementRequest,
  EditorTransaction,
  EditorTransactionMessage,
  RunEditorStatementRequest,
} from "@conch/rpc";

import { DbError } from "@conch/core/client";
import { CARD_SPEC_VERSION, rowsPhrase, sqlPrompt } from "@conch/rpc";

import type { RecordedAsk } from "@/lib/browser-ask-stub";

const TOKEN_TTL_MS = 120_000;
const PREVIEW_ROWS = 50;
const RUN_MS = 120;
const FROM_TABLE = /\bfrom\s+(?:[\w"]+\.)?"?(?<table>\w+)"?/i;
const FIRST_WORD = /^\s*(?<word>[a-z]+)/i;
const READS = new Set(["explain", "select", "show", "values", "with"]);
const OUTSIDE = new Set(["vacuum"]);

const ONE_ROW: TabularResult = {
  columns: [{ name: "?column?", typeName: "int4" }],
  executionTimeMs: 2,
  isTruncated: false,
  resultType: "tabular",
  rowCount: 1,
  rows: [[1]],
};

interface Session {
  startedAt: string;
  statements: string[];
}

interface Pending {
  connectionId: string;
  commits: boolean;
}

interface SqlEditorStubDeps {
  connectionName: (id: string) => {
    name: string;
    environment: string | null;
  };
  emit: (message: EditorTransactionMessage) => void;
  isAllowed: (connectionId: string) => boolean;
  preview: (table: string, limit: number) => TabularResult | null;
  remember: (params: AskParams, recorded: RecordedAsk, origin: "sql") => void;
}

const wait = (ms: number): Promise<void> => {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
};

const wordOf = (sql: string): string =>
  FIRST_WORD.exec(sql)?.groups?.word?.toLowerCase() ?? "";

const transactionOf = ({
  startedAt,
  statements,
}: Session): EditorTransaction => ({
  changedRows: statements.length,
  startedAt,
  statements: statements.length,
});

// Browser mode never runs SQL: a read shows a demo table, and every change
// counts as one row in a transaction that lives in this page.
export const createSqlEditorEmulator = (deps: SqlEditorStubDeps) => {
  const sessions = new Map<string, Session>();
  const tokens = new Map<string, Pending>();

  const announce = (connectionId: string) => {
    const session = sessions.get(connectionId);
    deps.emit({
      connectionId,
      reason: null,
      transaction: session ? transactionOf(session) : null,
    });
  };

  const end = (connectionId: string): EditorOutcome => {
    if (!sessions.delete(connectionId)) {
      throw new DbError("NO_TRANSACTION", "No transaction is open.");
    }
    announce(connectionId);
    return { kind: "ended" };
  };

  const open = (connectionId: string): Session => {
    const session = sessions.get(connectionId) ?? {
      startedAt: new Date().toISOString(),
      statements: [],
    };
    sessions.set(connectionId, session);
    return session;
  };

  const requireWrites = (connectionId: string) => {
    if (!deps.isAllowed(connectionId)) {
      throw new DbError(
        "WRITES_NOT_ALLOWED",
        `Changes are off for ${deps.connectionName(connectionId).name}.`
      );
    }
  };

  const read = (sql: string): EditorOutcome => {
    const table = FROM_TABLE.exec(sql)?.groups?.table;
    const result = table ? deps.preview(table, PREVIEW_ROWS) : ONE_ROW;
    if (!result) {
      throw new DbError("42P01", `relation "${table}" does not exist`);
    }
    return { kind: "rows", result };
  };

  const change = (connectionId: string, sql: string): EditorOutcome => {
    requireWrites(connectionId);
    open(connectionId).statements.push(sql);
    announce(connectionId);
    return { affectedRows: 1, executionTimeMs: 6, kind: "changed" };
  };

  const begin = (connectionId: string): EditorOutcome => {
    if (sessions.has(connectionId)) {
      throw new DbError("TRANSACTION_OPEN", "A transaction is already open.");
    }
    open(connectionId);
    announce(connectionId);
    return { kind: "began" };
  };

  const outcomeOf = (connectionId: string, sql: string): EditorOutcome => {
    const word = wordOf(sql);
    if (READS.has(word)) {
      return read(sql);
    }
    if (OUTSIDE.has(word)) {
      return { kind: "needs-confirmation" };
    }
    switch (word) {
      case "begin": {
        return begin(connectionId);
      }
      case "commit": {
        return sessions.get(connectionId)?.statements.length
          ? { kind: "needs-commit" }
          : end(connectionId);
      }
      case "rollback": {
        return end(connectionId);
      }
      default: {
        return change(connectionId, sql);
      }
    }
  };

  const previewFor = (
    pending: Pending,
    label: string,
    statement: string
  ): ActionPreview => {
    requireWrites(pending.connectionId);
    const token = crypto.randomUUID().replaceAll("-", "").slice(0, 22);
    tokens.set(token, pending);
    return {
      bound: [],
      compiled: { kind: "sql", params: [], statement },
      effect: "write",
      expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
      label,
      limits: {},
      target: { kind: "sql", ...deps.connectionName(pending.connectionId) },
      token,
    };
  };

  return {
    discard: (token: string): boolean => tokens.delete(token),

    execute: (token: string): ActionOutcome | null => {
      const pending = tokens.get(token);
      if (!pending) {
        return null;
      }
      tokens.delete(token);
      if (!pending.commits) {
        return { durationMs: 40, ok: true, summary: "Statement finished" };
      }
      const affectedRows =
        sessions.get(pending.connectionId)?.statements.length ?? 0;
      end(pending.connectionId);
      return {
        affectedRows,
        durationMs: 12,
        ok: true,
        summary: `Committed · ${rowsPhrase(affectedRows)} changed`,
      };
    },

    getTransaction: ({
      connectionId,
    }: {
      connectionId: string;
    }): EditorTransaction | null => {
      const session = sessions.get(connectionId);
      return session ? transactionOf(session) : null;
    },

    prepareCommit: ({
      connectionId,
    }: {
      connectionId: string;
    }): ActionPreview => {
      const statements = sessions.get(connectionId)?.statements ?? [];
      return previewFor(
        { commits: true, connectionId },
        `Commit ${statements.length} ${statements.length === 1 ? "statement" : "statements"}`,
        statements.map((sql) => `${sql};\n-- 1 row`).join("\n\n")
      );
    },

    prepareStatement: ({
      connectionId,
      sql,
    }: EditorStatementRequest): ActionPreview =>
      previewFor(
        { commits: false, connectionId },
        "Run without a transaction",
        `${sql};`
      ),

    run: async ({
      connectionId,
      remember,
      runId,
      sql,
    }: RunEditorStatementRequest): Promise<EditorOutcome> => {
      await wait(RUN_MS);
      const outcome = outcomeOf(connectionId, sql);
      if (remember && (outcome.kind === "rows" || outcome.kind === "changed")) {
        const prompt = sqlPrompt(sql);
        deps.remember(
          { askId: `${runId}:${prompt}`, connectionId, database: null, prompt },
          {
            columns: [],
            executionTimeMs: 0,
            rows: [],
            spec: {
              formats: {},
              title: prompt.slice(0, 80),
              version: CARD_SPEC_VERSION,
              view: { kind: "table" },
            },
            sql,
          },
          "sql"
        );
      }
      return outcome;
    },
  };
};
