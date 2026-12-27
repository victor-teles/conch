import type { Pool } from "./traits.ts";
import type { TabularResult } from "./types.ts";

import { DbError } from "./error.ts";

export interface StatementOutcome {
  result: TabularResult;
  affectedRows: number | null;
}

export interface RunStatementOptions {
  maxRows: number;
  signal: AbortSignal;
}

export interface SqlTransaction {
  readonly isOpen: boolean;
  // A statement that fails leaves the ones before it in place, unless the
  // error is TRANSACTION_LOST or TRANSACTION_ENDED.
  run(sql: string, options: RunStatementOptions): Promise<StatementOutcome>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

// A separate capability, like GuardedWrite: only the SQL editor asks for it.
export interface SqlTransactions {
  readonly transactional: boolean;
  beginTransaction(schema: string | null): Promise<SqlTransaction>;
}

export const supportsTransactions = (
  pool: Pool
): pool is Pool & SqlTransactions =>
  (pool as Partial<SqlTransactions>).transactional === true;

// What one engine does on the connection a transaction holds.
export interface TransactionPort {
  query(sql: string, maxRows: number): Promise<StatementOutcome>;
  // Remembers this point, so one failed statement can be undone.
  mark(): Promise<unknown>;
  // Forgets it. Fails when the statement ended the transaction itself.
  keep(): Promise<unknown>;
  // Goes back to it. Fails when the server already dropped the transaction.
  undo(): Promise<unknown>;
  interrupt(): Promise<unknown>;
  commit(): Promise<unknown>;
  rollback(): Promise<unknown>;
  release(): void;
  mapError(error: unknown): DbError;
  // Tells a transaction the failed statement committed from one the server
  // rolled back. Without it, every lost transaction was rolled back.
  committedBy?(error: unknown): boolean;
}

export const TRANSACTION_LOST = "TRANSACTION_LOST";
export const TRANSACTION_ENDED = "TRANSACTION_ENDED";

const closed = (): DbError =>
  new DbError("TRANSACTION_CLOSED", "This transaction is no longer open.");

const asSentence = (text: string): string =>
  /[.!?]$/.test(text) ? text : `${text}.`;

const lost = (cause: DbError): DbError =>
  new DbError(
    TRANSACTION_LOST,
    `${asSentence(cause.message)} The database rolled back the whole transaction.`
  );

const ended = (): DbError =>
  new DbError(
    TRANSACTION_ENDED,
    "This statement ended the transaction itself, so what ran before it may already be saved."
  );

const abortReason = (signal: AbortSignal): DbError =>
  signal.reason instanceof DbError ? signal.reason : DbError.cancelled();

export const createSqlTransaction = (
  port: TransactionPort,
  onClosed: () => void = () => {
    // nobody keeps track of this transaction
  }
): SqlTransaction => {
  let isOpen = true;
  let isBusy = false;

  const close = () => {
    isOpen = false;
    port.release();
    onClosed();
  };
  const abandon = async () => {
    try {
      await port.rollback();
    } catch {
      // the server has already ended it
    }
    close();
  };
  const undo = async (failure: DbError, cause: unknown): Promise<DbError> => {
    try {
      await port.undo();
      return failure;
    } catch {
      await abandon();
      return port.committedBy?.(cause) ? ended() : lost(failure);
    }
  };
  const interrupt = async () => {
    try {
      await port.interrupt();
    } catch {
      // the statement keeps running until it is done
    }
  };

  const runMarked = async (
    sql: string,
    { maxRows, signal }: RunStatementOptions
  ): Promise<StatementOutcome> => {
    try {
      await port.mark();
    } catch (error) {
      await abandon();
      throw lost(port.mapError(error));
    }
    signal.addEventListener("abort", interrupt, { once: true });
    let outcome: StatementOutcome;
    try {
      outcome = await port.query(sql, maxRows);
      if (signal.aborted) {
        throw abortReason(signal);
      }
    } catch (error) {
      throw await undo(
        signal.aborted ? abortReason(signal) : port.mapError(error),
        error
      );
    } finally {
      signal.removeEventListener("abort", interrupt);
    }
    try {
      await port.keep();
    } catch {
      await abandon();
      throw ended();
    }
    return outcome;
  };

  const requireIdle = () => {
    if (!isOpen) {
      throw closed();
    }
    if (isBusy) {
      throw new DbError("TRANSACTION_BUSY", "A statement is still running.");
    }
  };

  return {
    async commit() {
      requireIdle();
      isBusy = true;
      try {
        await port.commit();
      } catch (error) {
        const failure = port.mapError(error);
        await abandon();
        throw new DbError(
          failure.code,
          `${asSentence(failure.message)} Nothing was saved.`
        );
      }
      close();
    },
    get isOpen() {
      return isOpen;
    },
    async rollback() {
      if (isOpen) {
        await abandon();
      }
    },
    async run(sql, options) {
      requireIdle();
      if (options.signal.aborted) {
        throw abortReason(options.signal);
      }
      isBusy = true;
      try {
        return await runMarked(sql, options);
      } finally {
        isBusy = false;
      }
    },
  };
};

// A pool rolls back what is still open before it closes.
export class OpenTransactions {
  readonly #open = new Set<SqlTransaction>();

  start(port: TransactionPort): SqlTransaction {
    const transaction = createSqlTransaction(port, () =>
      this.#open.delete(transaction)
    );
    this.#open.add(transaction);
    return transaction;
  }

  async rollbackAll(): Promise<void> {
    await Promise.all([...this.#open].map((item) => item.rollback()));
  }
}
