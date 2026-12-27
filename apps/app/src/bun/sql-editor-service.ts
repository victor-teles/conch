import type { DatabaseConnection, Pool, StatementOutcome } from "@conch/core";
import type {
  ActionOutcome,
  ActionPreview,
  EditorOutcome,
  EditorTransaction,
  EditorTransactionMessage,
  RecentAsk,
} from "@conch/rpc";

import { ASK_MAX_ROWS } from "@conch/agent";
import {
  DbError,
  splitSqlStatements,
  supportsTransactions,
  TRANSACTION_ENDED,
} from "@conch/core";
import {
  EditorConnectionRequest,
  EditorStatementRequest,
  rowsPhrase,
  RunEditorStatementRequest,
} from "@conch/rpc";

import type { ActionSuccess } from "./action-executor.ts";
import type { AuditedRun, AuditedRunner } from "./audited-run.ts";
import type { EditorSession } from "./editor-session.ts";
import type { WritePermissions } from "./write-permissions.ts";

import { redactionFor } from "./audited-run.ts";
import { confirmationExpired, createConfirmTokens } from "./confirm-tokens.ts";
import { SQL_RUN_UNSUPPORTED_MESSAGE, tabular } from "./connection-access.ts";
import { recentStatement } from "./editor-history.ts";
import {
  changedRowsOf,
  scriptOf,
  statementsPhrase,
  transactionOf,
} from "./editor-session.ts";
import { planStatement } from "./statement-plan.ts";

export const IDLE_TRANSACTION_MS = 10 * 60_000;
export const OUTSIDE_STATEMENT_TIMEOUT_MS = 30 * 60_000;

const IDLE_REASON =
  "The transaction was open for 10 minutes without a statement, so Conch rolled it back.";
const DISCONNECTED_REASON =
  "The connection was closed, so its open transaction was rolled back.";

type Timer = ReturnType<typeof setTimeout>;

export interface SqlEditorDeps {
  findConnection(id: string): Promise<DatabaseConnection | null>;
  openPool(
    connection: DatabaseConnection
  ): Promise<{ pool: Pool; database: string }>;
  permissions: Pick<WritePermissions, "isAllowed">;
  runAudited: AuditedRunner;
  // Tables or columns may have changed, so nothing may use the old schema.
  schemaChanged(connectionId: string): void;
  remember(statement: RecentAsk): Promise<void>;
  send(message: EditorTransactionMessage): void;
  newId(): string;
  newToken(): string;
  now(): Date;
  setTimer(run: () => void, ms: number): Timer;
  clearTimer(timer: Timer): void;
}

interface ActiveRun {
  controller: AbortController;
  done: Promise<unknown>;
  runId: string;
}

interface Pending {
  connectionId: string;
  execute(): Promise<ActionOutcome>;
  // The transaction it was made for must not have changed since.
  isCurrent(): boolean;
}

interface EditorTarget {
  connection: DatabaseConnection;
  database: string;
  dialect: NonNullable<Pool["dialect"]>;
  pool: Pool;
}

const failure = (code: string, message: string): DbError =>
  new DbError(code, message);

const writesOff = ({ name }: DatabaseConnection): DbError =>
  failure(
    "WRITES_NOT_ALLOWED",
    `Changes are off for ${name}. Turn on Allow write actions in its settings.`
  );

const editorRun = (
  connection: DatabaseConnection,
  { label, statement }: { label: string; statement: string }
): AuditedRun => ({
  actionId: "sql-editor",
  auditWidgetId: null,
  bound: [],
  compiled: { kind: "sql", params: [], statement },
  effect: "write",
  label,
  redact: redactionFor(connection),
  summary: {
    environment: connection.environment ?? null,
    kind: "sql",
    name: connection.name,
  },
});

const editorOutcome = ({
  affectedRows,
  result,
}: StatementOutcome): EditorOutcome =>
  result.columns.length > 0
    ? { kind: "rows", result }
    : {
        affectedRows,
        executionTimeMs: result.executionTimeMs,
        kind: "changed",
      };

const commitLabel = (statements: number): string =>
  `Commit ${statementsPhrase(statements)}`;

// Runs the editor's statements one at a time. The first one that changes
// something opens a transaction that stays open until the user commits it
// through the confirm sheet or rolls it back.
export const createSqlEditorService = (deps: SqlEditorDeps) => {
  const sessions = new Map<string, EditorSession>();
  const idleTimers = new Map<string, Timer>();
  const active = new Map<string, ActiveRun>();
  const tokens = createConfirmTokens<Pending>(deps);

  const requireTarget = async (connectionId: string): Promise<EditorTarget> => {
    const connection = await deps.findConnection(connectionId);
    if (!connection) {
      throw failure("CONNECTION_MISSING", "This connection no longer exists.");
    }
    const { database, pool } = await deps.openPool(connection);
    const { dialect } = pool;
    if (!dialect) {
      throw failure("UNSUPPORTED_ENGINE", SQL_RUN_UNSUPPORTED_MESSAGE);
    }
    return { connection, database, dialect, pool };
  };

  const requireWrites = async (
    connection: DatabaseConnection
  ): Promise<void> => {
    if (!(await deps.permissions.isAllowed("connection", connection.id))) {
      throw writesOff(connection);
    }
  };

  const openSession = (connectionId: string): EditorSession | null => {
    const session = sessions.get(connectionId);
    return session?.transaction.isOpen ? session : null;
  };

  const stopIdleTimer = (connectionId: string): void => {
    const timer = idleTimers.get(connectionId);
    if (timer !== undefined) {
      deps.clearTimer(timer);
      idleTimers.delete(connectionId);
    }
  };

  const announce = (connectionId: string, reason: string | null): void => {
    const session = openSession(connectionId);
    deps.send({
      connectionId,
      reason,
      transaction: session ? transactionOf(session) : null,
    });
  };

  const endSession = (connectionId: string, reason: string | null): void => {
    stopIdleTimer(connectionId);
    if (sessions.delete(connectionId)) {
      announce(connectionId, reason);
    }
  };

  const rollBack = async (
    connectionId: string,
    reason: string | null
  ): Promise<void> => {
    const session = sessions.get(connectionId);
    await session?.transaction.rollback();
    endSession(connectionId, reason);
  };

  const restartIdleTimer = (connectionId: string): void => {
    stopIdleTimer(connectionId);
    if (openSession(connectionId)) {
      idleTimers.set(
        connectionId,
        deps.setTimer(
          () => rollBack(connectionId, IDLE_REASON),
          IDLE_TRANSACTION_MS
        )
      );
    }
  };

  const beginSession = async ({
    connection,
    database,
    pool,
  }: EditorTarget): Promise<EditorSession> => {
    if (!supportsTransactions(pool)) {
      throw failure(
        "WRITES_UNSUPPORTED",
        "Conch only reads from this database, so this statement can't run here."
      );
    }
    const transaction = await pool.beginTransaction(database);
    const session = {
      connection,
      startedAt: deps.now(),
      statements: [],
      transaction,
    };
    sessions.set(connection.id, session);
    return session;
  };

  // The log says so when a statement committed what ran before it.
  const recordEnded = async (
    { connection, statements }: EditorSession,
    sql: string,
    error: DbError
  ): Promise<void> => {
    const ran = [...statements, { affectedRows: null, sql }];
    try {
      await deps.runAudited(
        editorRun(connection, {
          label: `Run ${statementsPhrase(ran.length)}`,
          statement: scriptOf(ran),
        }),
        { kind: "task", run: () => Promise.reject(error) }
      );
    } catch (error) {
      console.error(
        `[editor] could not record an ended transaction: ${DbError.fromUnknown(error).code}`
      );
    }
  };

  const runInSession = async (
    session: EditorSession,
    sql: string,
    { changes, signal }: { changes: boolean; signal: AbortSignal }
  ): Promise<EditorOutcome> => {
    const { id } = session.connection;
    stopIdleTimer(id);
    try {
      const outcome = await session.transaction.run(sql, {
        maxRows: ASK_MAX_ROWS,
        signal,
      });
      if (changes) {
        session.statements.push({ affectedRows: outcome.affectedRows, sql });
      }
      announce(id, null);
      return editorOutcome(outcome);
    } catch (error) {
      const failed = DbError.fromUnknown(error);
      if (failed.code === TRANSACTION_ENDED) {
        await recordEnded(session, sql, failed);
        deps.schemaChanged(id);
      }
      if (!session.transaction.isOpen) {
        endSession(id, null);
      }
      throw failed;
    } finally {
      restartIdleTimer(id);
    }
  };

  const runWrite = async (
    target: EditorTarget,
    sql: string,
    signal: AbortSignal
  ): Promise<EditorOutcome> => {
    const { connection } = target;
    await requireWrites(connection);
    const open = openSession(connection.id);
    const session = open ?? (await beginSession(target));
    try {
      return await runInSession(session, sql, { changes: true, signal });
    } catch (error) {
      if (!open) {
        await rollBack(connection.id, null);
      }
      throw error;
    }
  };

  const runRead = async (
    { connection, database, pool }: EditorTarget,
    sql: string,
    signal: AbortSignal
  ): Promise<EditorOutcome> => {
    const session = openSession(connection.id);
    if (session) {
      return await runInSession(session, sql, { changes: false, signal });
    }
    const result = await pool.execute(sql, ASK_MAX_ROWS, database, signal, {
      readOnly: true,
    });
    return { kind: "rows", result: tabular(result) };
  };

  const begin = async (target: EditorTarget): Promise<EditorOutcome> => {
    const { id } = target.connection;
    if (openSession(id)) {
      throw failure("TRANSACTION_OPEN", "A transaction is already open.");
    }
    await beginSession(target);
    announce(id, null);
    restartIdleTimer(id);
    return { kind: "began" };
  };

  const requireSession = (connectionId: string): EditorSession => {
    const session = openSession(connectionId);
    if (!session) {
      throw failure("NO_TRANSACTION", "No transaction is open.");
    }
    return session;
  };

  // With nothing to save there is nothing to review.
  const endOrReview = async (connectionId: string): Promise<EditorOutcome> => {
    const { statements, transaction } = requireSession(connectionId);
    if (statements.length > 0) {
      return { kind: "needs-commit" };
    }
    await transaction.commit();
    endSession(connectionId, null);
    return { kind: "ended" };
  };

  const runPlanned = async (
    target: EditorTarget,
    sql: string,
    signal: AbortSignal
  ): Promise<EditorOutcome> => {
    const { connection, dialect } = target;
    const plan = planStatement(sql, dialect);
    switch (plan.kind) {
      case "read": {
        return await runRead(target, sql, signal);
      }
      case "write": {
        return await runWrite(target, sql, signal);
      }
      case "begin": {
        return await begin(target);
      }
      case "commit": {
        return await endOrReview(connection.id);
      }
      case "rollback": {
        requireSession(connection.id);
        await rollBack(connection.id, null);
        return { kind: "ended" };
      }
      case "outside": {
        return { kind: "needs-confirmation" };
      }
      case "refused": {
        throw failure("STATEMENT_REFUSED", plan.reason);
      }
      default: {
        throw new Error(`Unknown plan ${plan satisfies never}`);
      }
    }
  };

  const rememberStatement = async (
    { connection, dialect }: EditorTarget,
    sql: string,
    outcome: EditorOutcome
  ): Promise<void> => {
    const entry = recentStatement({
      askedAt: deps.now(),
      connectionId: connection.id,
      database: null,
      dialect,
      id: deps.newId(),
      outcome,
      sql,
    });
    if (!entry) {
      return;
    }
    try {
      await deps.remember(entry);
    } catch (error) {
      console.error(
        `[editor] could not record the statement: ${DbError.fromUnknown(error).code}`
      );
    }
  };

  const oneStatement = (target: EditorTarget, text: string): string => {
    const [statement, ...others] = splitSqlStatements(text, target.dialect);
    if (!statement || others.length > 0) {
      throw failure(
        "NOT_ONE_STATEMENT",
        statement
          ? "Run one statement at a time."
          : "There is no statement to run."
      );
    }
    return statement.text;
  };

  const previewOf = (pending: Pending, run: AuditedRun): ActionPreview => ({
    bound: run.bound,
    compiled: run.compiled,
    effect: run.effect,
    label: run.label,
    limits: {},
    target: run.summary,
    ...tokens.issue(pending),
  });

  const commit = async (session: EditorSession): Promise<ActionSuccess> => {
    const { connection, statements, transaction } = session;
    const affectedRows = changedRowsOf(statements);
    stopIdleTimer(connection.id);
    try {
      await transaction.commit();
    } finally {
      endSession(connection.id, null);
      deps.schemaChanged(connection.id);
    }
    return {
      affectedRows,
      ok: true,
      summary:
        affectedRows === 0
          ? "Committed"
          : `Committed · ${rowsPhrase(affectedRows)} changed`,
    };
  };

  const runOutside = async (
    { connection, database, pool }: EditorTarget,
    sql: string
  ): Promise<ActionSuccess> => {
    try {
      await pool.execute(
        sql,
        ASK_MAX_ROWS,
        database,
        AbortSignal.timeout(OUTSIDE_STATEMENT_TIMEOUT_MS)
      );
    } finally {
      deps.schemaChanged(connection.id);
    }
    return { ok: true, summary: "Statement finished" };
  };

  const stopRun = async (connectionId: string): Promise<void> => {
    const run = active.get(connectionId);
    run?.controller.abort(DbError.cancelled());
    await run?.done;
  };

  return {
    cancelRun(runId: unknown): void {
      for (const run of active.values()) {
        if (run.runId === runId) {
          run.controller.abort(DbError.cancelled());
        }
      }
    },

    // A connection that closes or is dialled again takes its transaction
    // with it.
    async connectionClosing(connectionId: string): Promise<void> {
      await stopRun(connectionId);
      await rollBack(connectionId, DISCONNECTED_REASON);
    },

    discardToken: tokens.discard,

    async execute(token: string): Promise<ActionOutcome> {
      const pending = tokens.take(token);
      const { connection } = await requireTarget(pending.connectionId);
      await requireWrites(connection);
      if (active.has(connection.id) || !pending.isCurrent()) {
        throw confirmationExpired();
      }
      return pending.execute();
    },

    getTransaction(input: unknown): EditorTransaction | null {
      const { connectionId } = EditorConnectionRequest.parse(input);
      const session = openSession(connectionId);
      return session ? transactionOf(session) : null;
    },

    owns: tokens.owns,

    async prepareCommit(input: unknown): Promise<ActionPreview> {
      const { connectionId } = EditorConnectionRequest.parse(input);
      const session = requireSession(connectionId);
      const { connection, statements } = session;
      await requireWrites(connection);
      const count = statements.length;
      const run = editorRun(connection, {
        label: commitLabel(count),
        statement: scriptOf(statements),
      });
      return previewOf(
        {
          connectionId,
          execute: () =>
            deps.runAudited(run, { kind: "task", run: () => commit(session) }),
          isCurrent: () =>
            openSession(connectionId) === session &&
            session.statements.length === count,
        },
        run
      );
    },

    async prepareStatement(input: unknown): Promise<ActionPreview> {
      const request = EditorStatementRequest.parse(input);
      const target = await requireTarget(request.connectionId);
      const sql = oneStatement(target, request.sql);
      const { connection, dialect } = target;
      if (planStatement(sql, dialect).kind !== "outside") {
        throw failure("STATEMENT_REFUSED", "This statement runs on its own.");
      }
      await requireWrites(connection);
      const isFree = () => openSession(connection.id) === null;
      if (!isFree()) {
        throw failure(
          "TRANSACTION_OPEN",
          "This statement can't run inside a transaction. Commit or roll back first."
        );
      }
      const run = editorRun(connection, {
        label: "Run without a transaction",
        statement: scriptOf([{ affectedRows: null, sql }]),
      });
      return previewOf(
        {
          connectionId: connection.id,
          execute: async () => {
            const outcome = await deps.runAudited(run, {
              kind: "task",
              run: () => runOutside(target, sql),
            });
            if (outcome.ok) {
              await rememberStatement(target, sql, {
                affectedRows: null,
                executionTimeMs: outcome.durationMs,
                kind: "changed",
              });
            }
            return outcome;
          },
          isCurrent: isFree,
        },
        run
      );
    },

    async run(input: unknown): Promise<EditorOutcome> {
      const { connectionId, remember, runId, sql } =
        RunEditorStatementRequest.parse(input);
      if (active.has(connectionId)) {
        throw failure("EDITOR_BUSY", "A statement is still running.");
      }
      const controller = new AbortController();
      const { promise, resolve } = Promise.withResolvers<void>();
      active.set(connectionId, { controller, done: promise, runId });
      try {
        const target = await requireTarget(connectionId);
        const statement = oneStatement(target, sql);
        const outcome = await runPlanned(target, statement, controller.signal);
        if (remember) {
          await rememberStatement(target, statement, outcome);
        }
        return outcome;
      } finally {
        active.delete(connectionId);
        resolve();
      }
    },
  };
};

export type SqlEditorService = ReturnType<typeof createSqlEditorService>;
