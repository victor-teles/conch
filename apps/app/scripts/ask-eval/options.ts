import type { AiProvider } from "@conch/rpc";

import { AI_PROVIDER_INFO, AI_PROVIDERS, isAiProvider } from "@conch/rpc";
import { parseArgs } from "node:util";

import type { EvalDatabaseName } from "./eval-case.ts";

import { EVAL_DATABASES } from "./eval-case.ts";

export interface ContextOptions {
  notes: boolean;
  schemaContext: boolean;
  coldValues: boolean;
}

interface CommonOptions {
  databases: readonly EvalDatabaseName[];
  only: string | null;
  outDir: string | null;
  context: ContextOptions;
  verbose: boolean;
}

export type EvalOptions =
  | (CommonOptions & { kind: "self-test" })
  | (CommonOptions & {
      kind: "model";
      provider: AiProvider;
      model: string;
      baseUrl: string | null;
    });

export type ParsedOptions =
  | { ok: true; options: EvalOptions }
  | { ok: false; message: string };

export const USAGE = `Usage: bun run eval:ask -- [--self-test | --provider <id> [--model <id>] [--base-url <url>]]
  [--db store|messy|all] [--only <case id>] [--out <dir>]
  [--notes] [--no-context] [--cold-values] [--verbose]

--notes sends the messy database's owner notes with each question.
--no-context turns off comments, value hints and saved-query examples.
--cold-values samples category values again for every case.
--verbose puts each case's system prompt in the report.

The API key is read from CONCH_EVAL_API_KEY.`;

const invalid = (message: string): ParsedOptions => ({
  message: `${message}\n\n${USAGE}`,
  ok: false,
});

const databasesOf = (value: string): readonly EvalDatabaseName[] | null => {
  if (value === "all") {
    return EVAL_DATABASES;
  }
  const match = EVAL_DATABASES.find((name) => name === value);
  return match ? [match] : null;
};

const readArgs = (argv: readonly string[]) =>
  parseArgs({
    args: [...argv],
    options: {
      "base-url": { type: "string" },
      "cold-values": { default: false, type: "boolean" },
      db: { default: "all", type: "string" },
      model: { type: "string" },
      "no-context": { default: false, type: "boolean" },
      notes: { default: false, type: "boolean" },
      only: { type: "string" },
      out: { type: "string" },
      provider: { type: "string" },
      "self-test": { default: false, type: "boolean" },
      verbose: { default: false, type: "boolean" },
    },
    strict: true,
  }).values;

export const parseEvalOptions = (argv: readonly string[]): ParsedOptions => {
  let values: ReturnType<typeof readArgs>;
  try {
    values = readArgs(argv);
  } catch (error) {
    return invalid(error instanceof Error ? error.message : String(error));
  }
  const databases = databasesOf(values.db);
  if (!databases) {
    return invalid(`Unknown --db "${values.db}".`);
  }
  const common = {
    context: {
      coldValues: values["cold-values"],
      notes: values.notes,
      schemaContext: !values["no-context"],
    },
    databases,
    only: values.only ?? null,
    outDir: values.out ?? null,
    verbose: values.verbose,
  };
  if (values["self-test"]) {
    return { ok: true, options: { ...common, kind: "self-test" } };
  }
  const { provider } = values;
  if (provider === undefined || !isAiProvider(provider)) {
    return invalid(
      `Pass --self-test or --provider (${AI_PROVIDERS.join(", ")}).`
    );
  }
  const model = values.model ?? AI_PROVIDER_INFO[provider].defaultModel;
  if (model === null) {
    return invalid(`--model is required for ${provider}.`);
  }
  return {
    ok: true,
    options: {
      ...common,
      baseUrl: values["base-url"] ?? null,
      kind: "model",
      model,
      provider,
    },
  };
};
