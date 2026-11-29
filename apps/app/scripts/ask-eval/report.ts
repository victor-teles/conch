import type { CaseResult, FailureKind } from "./run-case.ts";

export interface ReportContext {
  notes: boolean;
  schemaContext: boolean;
  coldValues: boolean;
}

export interface ReportMeta {
  provider: string;
  model: string;
  context: ReportContext;
  baseUrl: string | null;
  gitSha: string;
  caseSetHash: string;
  startedAt: string;
  selfTest: boolean;
}

export interface Accuracy {
  name: string;
  cases: number;
  passed: number;
  accuracy: number;
}

export interface EvalReport {
  meta: ReportMeta;
  overall: Accuracy;
  byDatabase: Accuracy[];
  byTag: Accuracy[];
  failures: Record<FailureKind, number>;
  timing: {
    firstTokenMedianMs: number | null;
    firstTokenP90Ms: number | null;
    totalMedianMs: number | null;
  };
  repairs: { casesRepaired: number; rate: number; total: number };
  readsClock: number;
  cases: CaseResult[];
}

export interface RenderOptions {
  secrets: readonly string[];
}

const FAILURE_KINDS: readonly FailureKind[] = [
  "wrong-rows",
  "extra-columns",
  "guard-refused",
  "query-failed",
  "ai-error",
  "timeout",
];

export const percentile = (
  values: readonly number[],
  fraction: number
): number | null => {
  if (values.length === 0) {
    return null;
  }
  const sorted = values.toSorted((a, b) => a - b);
  const rank = Math.ceil(fraction * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] ?? null;
};

const accuracyOf = (name: string, results: readonly CaseResult[]): Accuracy => {
  const passed = results.filter((result) => result.outcome === "pass").length;
  return {
    accuracy: results.length === 0 ? 0 : passed / results.length,
    cases: results.length,
    name,
    passed,
  };
};

const groupBy = (
  results: readonly CaseResult[],
  keysOf: (result: CaseResult) => readonly string[]
): Accuracy[] => {
  const groups = new Map<string, CaseResult[]>();
  for (const result of results) {
    for (const key of keysOf(result)) {
      groups.set(key, [...(groups.get(key) ?? []), result]);
    }
  }
  return [...groups.entries()]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([name, group]) => accuracyOf(name, group));
};

const countFailures = (
  results: readonly CaseResult[]
): Record<FailureKind, number> => {
  const counts: Record<FailureKind, number> = {
    "ai-error": 0,
    "extra-columns": 0,
    "guard-refused": 0,
    "query-failed": 0,
    timeout: 0,
    "wrong-rows": 0,
  };
  for (const result of results) {
    if (result.outcome !== "pass") {
      counts[result.outcome] += 1;
    }
  }
  return counts;
};

export const buildReport = (
  meta: ReportMeta,
  results: readonly CaseResult[]
): EvalReport => {
  const firstTokens = results.flatMap((result) =>
    result.firstTokenMs === null ? [] : [result.firstTokenMs]
  );
  const totalRepairs = results.reduce((sum, result) => sum + result.repairs, 0);
  const repaired = results.filter((result) => result.repairs > 0).length;
  return {
    byDatabase: groupBy(results, (result) => [result.database]),
    byTag: groupBy(results, (result) => result.tags),
    cases: [...results],
    failures: countFailures(results),
    meta: {
      baseUrl: meta.baseUrl,
      caseSetHash: meta.caseSetHash,
      context: {
        coldValues: meta.context.coldValues,
        notes: meta.context.notes,
        schemaContext: meta.context.schemaContext,
      },
      gitSha: meta.gitSha,
      model: meta.model,
      provider: meta.provider,
      selfTest: meta.selfTest,
      startedAt: meta.startedAt,
    },
    overall: accuracyOf("all", results),
    readsClock: results.filter((result) => result.readsClock).length,
    repairs: {
      casesRepaired: repaired,
      rate: results.length === 0 ? 0 : repaired / results.length,
      total: totalRepairs,
    },
    timing: {
      firstTokenMedianMs: percentile(firstTokens, 0.5),
      firstTokenP90Ms: percentile(firstTokens, 0.9),
      totalMedianMs: percentile(
        results.map((result) => result.totalMs),
        0.5
      ),
    },
  };
};

const scrub = (text: string, secrets: readonly string[]): string => {
  let clean = text;
  for (const secret of secrets) {
    if (secret.length > 0) {
      clean = clean.replaceAll(secret, "[redacted]");
    }
  }
  return clean;
};

const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;

const millis = (value: number | null): string =>
  value === null ? "n/a" : `${value} ms`;

const cell = (text: string): string =>
  text
    .replaceAll(/\s+/g, " ")
    .trim()
    .replaceAll("|", String.raw`\|`);

const code = (text: string | null): string =>
  text === null || text.trim() === ""
    ? "none"
    : `\`${cell(text).replaceAll("`", "'")}\``;

const accuracyRows = (rows: readonly Accuracy[]): string[] =>
  rows.map(
    (row) =>
      `| ${row.name} | ${row.passed} | ${row.cases} | ${percent(row.accuracy)} |`
  );

const accuracyTable = (label: string, rows: readonly Accuracy[]): string[] => [
  `| ${label} | Passed | Cases | Accuracy |`,
  "| --- | ---: | ---: | ---: |",
  ...accuracyRows(rows),
];

const failureRows = (report: EvalReport): string[] =>
  report.cases
    .filter((result) => result.outcome !== "pass")
    .map(
      (result) =>
        `| ${result.id} | ${cell(result.question)} | ${result.outcome} | ${code(result.goldSql)} | ${code(result.sql)} |`
    );

const onOff = (value: boolean): string => (value ? "on" : "off");

const contextLabel = ({
  notes,
  schemaContext,
  coldValues,
}: ReportContext): string =>
  `owner notes ${onOff(notes)}; comments, value hints and saved-query examples ${onOff(schemaContext)}${schemaContext && coldValues ? " (value hints sampled again for every case)" : ""}`;

const promptSections = (report: EvalReport): string[] =>
  report.cases.flatMap((result) =>
    result.systemPrompt === null
      ? []
      : [
          `## System prompt: ${result.id}`,
          "",
          `> ${cell(result.question)}`,
          "",
          "````text",
          result.systemPrompt,
          "````",
          "",
        ]
  );

export const renderMarkdown = (
  report: EvalReport,
  { secrets }: RenderOptions
): string => {
  const { meta, timing, repairs } = report;
  const failed = failureRows(report);
  const lines = [
    `# Ask eval: ${meta.provider} / ${meta.model}`,
    "",
    `- Started: ${meta.startedAt}`,
    `- Git SHA: \`${meta.gitSha}\``,
    `- Case set: \`${meta.caseSetHash}\` (${report.overall.cases} cases)`,
    ...(meta.baseUrl === null ? [] : [`- Base URL: ${meta.baseUrl}`]),
    ...(meta.selfTest
      ? ["- Self-test: the model replies with each gold query"]
      : []),
    `- Context: ${contextLabel(meta.context)}`,
    "",
    "## Accuracy",
    "",
    ...accuracyTable("Set", [...report.byDatabase, report.overall]),
    "",
    "## Accuracy by tag",
    "",
    ...accuracyTable("Tag", report.byTag),
    "",
    "## Failures by kind",
    "",
    "| Kind | Cases |",
    "| --- | ---: |",
    ...FAILURE_KINDS.map((kind) => `| ${kind} | ${report.failures[kind]} |`),
    "",
    "`extra-columns` means the rows were right and the only difference was extra columns.",
    "",
    "## Timing and repairs",
    "",
    "| Measure | Value |",
    "| --- | ---: |",
    `| Time to first SQL token, median | ${millis(timing.firstTokenMedianMs)} |`,
    `| Time to first SQL token, p90 | ${millis(timing.firstTokenP90Ms)} |`,
    `| Total time to result, median | ${millis(timing.totalMedianMs)} |`,
    `| Cases with a repair | ${repairs.casesRepaired} (${percent(repairs.rate)}) |`,
    `| Repairs in total | ${repairs.total} |`,
    `| Generated SQL that reads the database clock | ${report.readsClock} |`,
    "",
    "## Failed cases",
    "",
    ...(failed.length === 0
      ? ["None."]
      : [
          "| Case | Question | Kind | Gold SQL | Generated SQL |",
          "| --- | --- | --- | --- | --- |",
          ...failed,
        ]),
    "",
    ...promptSections(report),
  ];
  return scrub(lines.join("\n"), secrets);
};

export const renderJson = (
  report: EvalReport,
  { secrets }: RenderOptions
): string => scrub(`${JSON.stringify(report, null, 2)}\n`, secrets);

const slug = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9.]+/g, "-")
    .replaceAll(/^-+|-+$/g, "");

const contextSuffix = ({
  notes,
  schemaContext,
  coldValues,
}: ReportContext): string =>
  `${notes ? "-notes" : ""}${schemaContext ? "" : "-no-context"}${schemaContext && coldValues ? "-cold" : ""}`;

export const reportBaseName = (meta: ReportMeta): string =>
  `${meta.startedAt.slice(0, 10)}-${slug(meta.provider)}-${slug(meta.model)}${contextSuffix(meta.context)}`;

const summaryRow = (row: Accuracy): string =>
  `${row.name.padEnd(12)} ${`${row.passed}/${row.cases}`.padStart(7)}  ${percent(row.accuracy)}`;

export const summaryLines = (report: EvalReport): string[] => {
  const notes = report.byTag.filter((row) => row.name === "needs-notes");
  return [...report.byDatabase, report.overall, ...notes].map(summaryRow);
};
