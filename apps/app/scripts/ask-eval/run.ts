#!/usr/bin/env bun
import type { LanguageModel } from "@conch/agent";

import { createAIModel } from "@conch/agent";
import { AI_PROVIDER_INFO } from "@conch/rpc";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { EvalCase, EvalSet } from "./eval-case.ts";
import type { EvalOptions } from "./options.ts";
import type { ReportMeta } from "./report.ts";
import type { CaseResult } from "./run-case.ts";

import { MESSY_CASES } from "./cases/messy.ts";
import { STORE_CASES } from "./cases/store.ts";
import { openEvalDatabase } from "./databases.ts";
import { validateEvalSets } from "./eval-case.ts";
import { withEvalContext } from "./eval-context.ts";
import { parseEvalOptions } from "./options.ts";
import {
  buildReport,
  renderJson,
  renderMarkdown,
  reportBaseName,
  summaryLines,
} from "./report.ts";
import { CASE_CONCURRENCY, mapConcurrent, runCase } from "./run-case.ts";
import { scriptedModel } from "./scripted-model.ts";

const REPO_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  ".."
);
const DEFAULT_OUT_DIR = join(REPO_ROOT, ".factory", "evals", "ask");
const API_KEY_VARIABLE = "CONCH_EVAL_API_KEY";

const ALL_SETS: readonly EvalSet[] = [STORE_CASES, MESSY_CASES];

const exitWith = (message: string, code: number): never => {
  console.error(message);
  process.exit(code);
};

const selectSets = (options: EvalOptions): EvalSet[] =>
  ALL_SETS.filter((set) => options.databases.includes(set.database))
    .map((set) => ({
      ...set,
      cases: set.cases.filter(
        (evalCase) => options.only === null || evalCase.id === options.only
      ),
    }))
    .filter((set) => set.cases.length > 0);

const gitSha = (): string => {
  const result = Bun.spawnSync(["git", "rev-parse", "HEAD"], {
    cwd: REPO_ROOT,
  });
  return result.success ? result.stdout.toString().trim() : "unknown";
};

const caseSetHash = (sets: readonly EvalSet[]): string =>
  createHash("sha256").update(JSON.stringify(sets)).digest("hex").slice(0, 12);

type ModelFor = (evalCase: EvalCase) => LanguageModel;

const modelSource = (options: EvalOptions, apiKey: string): ModelFor => {
  if (options.kind === "self-test") {
    return (evalCase) => scriptedModel([evalCase.goldSql]).model;
  }
  const model = createAIModel(
    {
      apiKey,
      provider: options.provider,
      ...(options.baseUrl === null ? {} : { baseUrl: options.baseUrl }),
    },
    options.model
  );
  return () => model;
};

const readApiKey = (options: EvalOptions): string => {
  const key = process.env[API_KEY_VARIABLE] ?? "";
  if (
    options.kind === "model" &&
    AI_PROVIDER_INFO[options.provider].needsKey &&
    key === ""
  ) {
    return exitWith(
      `Set ${API_KEY_VARIABLE} to run against ${options.provider}.`,
      2
    );
  }
  return key;
};

const reportMeta = (
  options: EvalOptions,
  sets: readonly EvalSet[]
): ReportMeta => ({
  baseUrl: options.kind === "model" ? options.baseUrl : null,
  caseSetHash: caseSetHash(sets),
  context: options.context,
  gitSha: gitSha(),
  model: options.kind === "model" ? options.model : "gold",
  provider: options.kind === "model" ? options.provider : "self-test",
  selfTest: options.kind === "self-test",
  startedAt: new Date().toISOString(),
});

const runSets = async (
  sets: readonly EvalSet[],
  modelFor: ModelFor,
  directory: string,
  options: EvalOptions
): Promise<CaseResult[]> => {
  const results: CaseResult[] = [];
  for (const set of sets) {
    const opened = await openEvalDatabase(set.database, directory);
    const { target, contextFor } = withEvalContext(opened, options.context);
    try {
      const setResults = await mapConcurrent(
        set.cases,
        CASE_CONCURRENCY,
        async (evalCase) => {
          const result = await runCase({
            evalCase,
            model: modelFor(evalCase),
            recordPrompt: options.verbose,
            target: { ...target, context: contextFor() },
          });
          console.log(
            `${result.outcome.padEnd(13)} ${result.id.padEnd(10)} ${result.totalMs} ms`
          );
          return result;
        }
      );
      results.push(...setResults);
    } finally {
      await opened.pool.close();
    }
  }
  return results;
};

const main = async (): Promise<void> => {
  const parsed = parseEvalOptions(process.argv.slice(2));
  if (!parsed.ok) {
    exitWith(parsed.message, 2);
    return;
  }
  const { options } = parsed;
  const sets = selectSets(options);
  if (sets.length === 0) {
    exitWith("No cases match the filters.", 2);
  }
  const problems = validateEvalSets(sets);
  if (problems.length > 0) {
    exitWith(`The case files are invalid:\n${problems.join("\n")}`, 1);
  }
  const apiKey = readApiKey(options);
  const meta = reportMeta(options, sets);
  const directory = mkdtempSync(join(tmpdir(), "conch-ask-eval-"));
  let results: CaseResult[];
  try {
    results = await runSets(
      sets,
      modelSource(options, apiKey),
      directory,
      options
    );
  } finally {
    rmSync(directory, { force: true, recursive: true });
  }
  const report = buildReport(meta, results);
  const render = { secrets: [apiKey] };
  const outDir =
    options.outDir ?? (options.kind === "self-test" ? null : DEFAULT_OUT_DIR);
  console.log(`\n${summaryLines(report).join("\n")}`);
  if (outDir !== null) {
    mkdirSync(outDir, { recursive: true });
    const base = join(outDir, reportBaseName(meta));
    writeFileSync(`${base}.json`, renderJson(report, render));
    writeFileSync(`${base}.md`, renderMarkdown(report, render));
    console.log(`Report written to ${base}.md`);
  }
  if (
    options.kind === "self-test" &&
    report.overall.passed !== report.overall.cases
  ) {
    for (const result of results.filter((item) => item.outcome !== "pass")) {
      console.error(`${result.id}: ${result.outcome} ${result.detail ?? ""}`);
    }
    process.exit(1);
  }
};

await main();
