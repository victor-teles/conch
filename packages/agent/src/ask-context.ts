import type { SchemaInfo } from "@conch/core";

import { isSqlDialect, MAX_AI_NOTES, redactPii } from "@conch/core/client";

import type { AskPorts } from "./ask.ts";
import type { AskExample } from "./examples.ts";
import type { ColumnRef, ValueHints } from "./value-candidates.ts";

import { pickExamples } from "./examples.ts";
import { createRelevance, selectRelevantSchema } from "./schema-filter.ts";
import { plainLines } from "./untrusted-text.ts";
import { categoryCandidates } from "./value-candidates.ts";

export const CONTEXT_BUDGET_MS = 1500;
export const MAX_SYSTEM_PROMPT = 60_000;

export interface AskContext {
  schema: SchemaInfo;
  omittedTables: number;
  notes: string | undefined;
  examples: readonly AskExample[];
  valueHints: ValueHints;
}

const NO_HINTS: ValueHints = new Map();

const settled = async <T>(work: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await work();
  } catch {
    return fallback;
  }
};

const withinBudget = async <T>(
  work: () => Promise<T>,
  fallback: T
): Promise<T> => {
  const timeout = Promise.withResolvers<T>();
  const timer = setTimeout(() => timeout.resolve(fallback), CONTEXT_BUDGET_MS);
  try {
    return await Promise.race([settled(work, fallback), timeout.promise]);
  } finally {
    clearTimeout(timer);
  }
};

const redactText = (ports: AskPorts, text: string): string =>
  ports.redact.enabled
    ? redactPii(text, { customPatterns: ports.redact.customPatterns }).text
    : text;

const notesOf = (ports: AskPorts): string | undefined => {
  const notes = plainLines(ports.notes ?? "", MAX_AI_NOTES);
  return notes ? redactText(ports, notes) : undefined;
};

const loadExamples = async (
  ports: AskPorts
): Promise<readonly AskExample[]> => {
  const { loadExamples: load } = ports;
  return load ? await withinBudget(load, []) : [];
};

const loadValueHints = async (
  ports: AskPorts,
  columns: readonly ColumnRef[],
  signal: AbortSignal
): Promise<ValueHints> => {
  const { loadValueHints: load } = ports;
  return load && columns.length > 0
    ? await withinBudget(() => load(columns, signal), NO_HINTS)
    : NO_HINTS;
};

export const loadAskContext = async (
  ports: AskPorts,
  question: string,
  signal: AbortSignal
): Promise<AskContext> => {
  const usesSql = isSqlDialect(ports.engine.language);
  const [schema, saved] = await Promise.all([
    ports.loadSchema(),
    usesSql ? loadExamples(ports) : [],
  ]);
  const notes = notesOf(ports);
  const examples = pickExamples(saved, question).map((example) => ({
    sql: redactText(ports, example.sql),
    title: redactText(ports, example.title),
  }));
  const relevanceContext = {
    exampleSql: examples.map((example) => example.sql),
    notes,
  };
  const filtered = selectRelevantSchema(schema, question, relevanceContext);
  const candidates = usesSql
    ? categoryCandidates(
        filtered.schema,
        createRelevance(question, relevanceContext)
      )
    : [];
  return {
    ...filtered,
    examples,
    notes,
    valueHints: await loadValueHints(ports, candidates, signal),
  };
};

interface PromptParts {
  comments: boolean;
  valueHints: ValueHints | undefined;
  examples: readonly AskExample[];
}

const promptLevels = (context: AskContext): PromptParts[] => [
  {
    comments: true,
    examples: context.examples,
    valueHints: context.valueHints,
  },
  { comments: true, examples: [], valueHints: context.valueHints },
  { comments: true, examples: [], valueHints: undefined },
  { comments: false, examples: [], valueHints: undefined },
];

export const contextSystemPrompt = (
  ports: AskPorts,
  context: AskContext,
  maxLength = MAX_SYSTEM_PROMPT
): string => {
  const render = ({ comments, valueHints, examples }: PromptParts) =>
    ports.engine.systemPrompt({
      connectionLabel: ports.connectionLabel,
      examples,
      notes: context.notes,
      schemaText: ports.engine.formatSchema(context.schema, {
        comments,
        omittedTables: context.omittedTables,
        redact: ports.redact,
        valueHints,
      }),
      today: ports.now(),
    });
  let system = "";
  for (const parts of promptLevels(context)) {
    system = render(parts);
    if (system.length <= maxLength) {
      return system;
    }
  }
  return system;
};

export const askSystemPrompt = async (
  ports: AskPorts,
  question: string,
  signal: AbortSignal
): Promise<string> =>
  contextSystemPrompt(ports, await loadAskContext(ports, question, signal));
