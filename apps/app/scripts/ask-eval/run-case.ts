import type { AskPorts, LanguageModel } from "@conch/agent";
import type { SchemaInfo, TabularResult } from "@conch/core";
import type { AskErrorCode, AskEvent } from "@conch/rpc";

import { askSystemPrompt, runAsk, sqlEngine } from "@conch/agent";

import type { EvalCase, EvalDatabaseName, EvalTag } from "./eval-case.ts";

import { compareResults } from "./compare.ts";
import { EVAL_NOW } from "./eval-case.ts";

export const CASE_TIMEOUT_MS = 120_000;
export const CASE_CONCURRENCY = 4;

export type FailureKind =
  | "wrong-rows"
  | "extra-columns"
  | "guard-refused"
  | "query-failed"
  | "ai-error"
  | "timeout";

export type CaseOutcome = "pass" | FailureKind;

export type CaseContext = Pick<
  AskPorts,
  "loadExamples" | "loadValueHints" | "notes"
>;

export interface CaseTarget {
  database: EvalDatabaseName;
  label: string;
  schema: SchemaInfo;
  execute: AskPorts["execute"];
  context?: CaseContext;
}

export interface CaseResult {
  id: string;
  database: EvalDatabaseName;
  question: string;
  tags: readonly EvalTag[];
  outcome: CaseOutcome;
  detail: string | null;
  goldSql: string;
  sql: string | null;
  repairs: number;
  firstTokenMs: number | null;
  totalMs: number;
  readsClock: boolean;
  systemPrompt: string | null;
}

export interface RunCaseInput {
  evalCase: EvalCase;
  target: CaseTarget;
  model: LanguageModel;
  timeoutMs?: number;
  recordPrompt?: boolean;
}

type ResultEvent = Extract<AskEvent, { type: "result" }>;
type ErrorEvent = Extract<AskEvent, { type: "error" }>;

const ERROR_KINDS: Record<AskErrorCode, FailureKind> = {
  AI_AUTH: "ai-error",
  AI_NETWORK: "ai-error",
  AI_RATE_LIMIT: "ai-error",
  CANCELLED: "timeout",
  INVALID_SPEC: "ai-error",
  NOT_READ_ONLY: "guard-refused",
  NO_AI_SETTINGS: "ai-error",
  QUERY_FAILED: "query-failed",
  TIMEOUT: "timeout",
  UNSUPPORTED_ENGINE: "query-failed",
};

const READS_CLOCK = /'now'|\bcurrent_(?:date|time|timestamp)\b/i;

const portsFor = (target: CaseTarget, model: LanguageModel): AskPorts => ({
  ...target.context,
  connectionLabel: target.label,
  engine: sqlEngine("sqlite"),
  execute: target.execute,
  loadSchema: () => {
    const { schema } = target;
    return Promise.resolve(schema);
  },
  model,
  now: () => EVAL_NOW,
  redact: { customPatterns: [], enabled: false },
});

const runGold = async (
  evalCase: EvalCase,
  target: CaseTarget
): Promise<TabularResult> => {
  try {
    return await target.execute(evalCase.goldSql, new AbortController().signal);
  } catch (error) {
    throw new Error(`Gold SQL for ${evalCase.id} failed: ${String(error)}`, {
      cause: error,
    });
  }
};

interface AskTrace {
  sql: string | null;
  repairs: number;
  firstTokenMs: number | null;
  ending: ResultEvent | ErrorEvent | null;
}

// Leaving the loop at the result event closes the generator, so the second
// model call that shapes the card never starts.
const traceAsk = async (
  question: string,
  ports: AskPorts,
  timeoutMs: number,
  started: number
): Promise<AskTrace> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const trace: AskTrace = {
    ending: null,
    firstTokenMs: null,
    repairs: 0,
    sql: null,
  };
  try {
    for await (const event of runAsk(question, ports, controller.signal)) {
      if (event.type === "sqlDelta" && trace.firstTokenMs === null) {
        trace.firstTokenMs = Math.round(performance.now() - started);
      } else if (event.type === "sqlReset") {
        trace.repairs += 1;
      } else if (event.type === "sqlDone") {
        trace.sql = event.sql;
      } else if (event.type === "result" || event.type === "error") {
        trace.ending = event;
        break;
      }
    }
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  return trace;
};

const judge = (
  evalCase: EvalCase,
  gold: TabularResult,
  ending: AskTrace["ending"]
): { outcome: CaseOutcome; detail: string | null } => {
  if (ending === null) {
    return { detail: "The ask ended without a result.", outcome: "ai-error" };
  }
  if (ending.type === "error") {
    return { detail: ending.message, outcome: ERROR_KINDS[ending.code] };
  }
  const verdict = compareResults(gold, ending, evalCase.compare);
  return verdict.ok
    ? { detail: null, outcome: "pass" }
    : { detail: verdict.detail, outcome: verdict.kind };
};

const promptOf = async (question: string, ports: AskPorts): Promise<string> =>
  await askSystemPrompt(ports, question, new AbortController().signal);

export const runCase = async ({
  evalCase,
  target,
  model,
  timeoutMs = CASE_TIMEOUT_MS,
  recordPrompt = false,
}: RunCaseInput): Promise<CaseResult> => {
  const gold = await runGold(evalCase, target);
  const ports = portsFor(target, model);
  const started = performance.now();
  const trace = await traceAsk(evalCase.question, ports, timeoutMs, started);
  const totalMs = Math.round(performance.now() - started);
  const systemPrompt = recordPrompt
    ? await promptOf(evalCase.question, ports)
    : null;
  const sql =
    trace.sql ??
    (trace.ending?.type === "error" ? (trace.ending.sql ?? null) : null);
  return {
    ...judge(evalCase, gold, trace.ending),
    database: target.database,
    firstTokenMs: trace.firstTokenMs,
    goldSql: evalCase.goldSql,
    id: evalCase.id,
    question: evalCase.question,
    readsClock: sql !== null && READS_CLOCK.test(sql),
    repairs: trace.repairs,
    sql,
    systemPrompt,
    tags: evalCase.tags,
    totalMs,
  };
};

export const mapConcurrent = async <T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>
): Promise<R[]> => {
  const results: R[] = [];
  const queue = items.entries();
  const worker = async (): Promise<void> => {
    for (const [index, item] of queue) {
      results[index] = await work(item);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
};
