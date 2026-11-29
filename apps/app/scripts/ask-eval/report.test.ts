import { describe, expect, it } from "vitest";

import type { ReportMeta } from "./report.ts";
import type { CaseResult } from "./run-case.ts";

import {
  buildReport,
  percentile,
  renderJson,
  renderMarkdown,
  reportBaseName,
  summaryLines,
} from "./report.ts";

const FAKE_KEY = "sk-test-0123456789abcdef";

const meta: ReportMeta = {
  baseUrl: null,
  caseSetHash: "abc123def456",
  context: { coldValues: false, notes: false, schemaContext: true },
  gitSha: "9bc93682",
  model: "claude-opus-5-5",
  provider: "anthropic",
  selfTest: false,
  startedAt: "2026-11-28T10:00:00.000Z",
};

const result = (overrides: Partial<CaseResult>): CaseResult => ({
  database: "store",
  detail: null,
  firstTokenMs: 100,
  goldSql: "SELECT COUNT(*) FROM customers",
  id: "store-001",
  outcome: "pass",
  question: "How many customers do we have?",
  readsClock: false,
  repairs: 0,
  sql: "SELECT COUNT(*) FROM customers",
  systemPrompt: null,
  tags: ["count"],
  totalMs: 1000,
  ...overrides,
});

const results: CaseResult[] = [
  result({ firstTokenMs: 100, id: "store-001", totalMs: 1000 }),
  result({
    firstTokenMs: 300,
    id: "store-002",
    outcome: "wrong-rows",
    repairs: 1,
    sql: "SELECT COUNT(*) FROM orders | x",
    tags: ["count", "time"],
    totalMs: 3000,
  }),
  result({
    database: "messy",
    firstTokenMs: null,
    id: "messy-001",
    outcome: "ai-error",
    readsClock: true,
    sql: null,
    tags: ["needs-notes"],
    totalMs: 2000,
  }),
];

describe("percentile", () => {
  it("uses the nearest rank and handles empty input", () => {
    expect(percentile([5, 1, 3, 2, 4], 0.5)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(9);
    expect(percentile([7], 0.9)).toBe(7);
    expect(percentile([], 0.5)).toBeNull();
  });
});

describe("buildReport", () => {
  const report = buildReport(meta, results);

  it("aggregates accuracy per database and per tag", () => {
    expect(report.overall).toStrictEqual({
      accuracy: 1 / 3,
      cases: 3,
      name: "all",
      passed: 1,
    });
    expect(
      report.byDatabase.map(({ name, passed, cases }) => [name, passed, cases])
    ).toStrictEqual([
      ["messy", 0, 1],
      ["store", 1, 2],
    ]);
    expect(
      report.byTag.map(({ name, passed, cases }) => [name, passed, cases])
    ).toStrictEqual([
      ["count", 1, 2],
      ["needs-notes", 0, 1],
      ["time", 0, 1],
    ]);
  });

  it("summarises timing, repairs, failures and clock reads", () => {
    expect(report.timing).toStrictEqual({
      firstTokenMedianMs: 100,
      firstTokenP90Ms: 300,
      totalMedianMs: 2000,
    });
    expect(report.repairs).toStrictEqual({
      casesRepaired: 1,
      rate: 1 / 3,
      total: 1,
    });
    expect(report.failures).toMatchObject({ "ai-error": 1, "wrong-rows": 1 });
    expect(report.readsClock).toBe(1);
  });

  it("keeps only the known meta fields", () => {
    const leaky = { ...meta, apiKey: FAKE_KEY };
    expect(Object.keys(buildReport(leaky, results).meta)).not.toContain(
      "apiKey"
    );
  });
});

describe("rendering", () => {
  const leaky = { ...meta, apiKey: FAKE_KEY };
  const withSecret = results.map((item) =>
    item.outcome === "ai-error"
      ? { ...item, detail: `Bad key ${FAKE_KEY}` }
      : item
  );
  const report = buildReport(leaky, withSecret);
  const options = { secrets: [FAKE_KEY] };

  it("never writes the API key", () => {
    expect(renderJson(report, options)).not.toContain(FAKE_KEY);
    expect(renderMarkdown(report, options)).not.toContain(FAKE_KEY);
    expect(renderJson(report, options)).toContain("[redacted]");
  });

  it("writes the header and the accuracy tables", () => {
    const markdown = renderMarkdown(report, options);
    expect(markdown).toContain("# Ask eval: anthropic / claude-opus-5-5");
    expect(markdown).toContain("- Git SHA: `9bc93682`");
    expect(markdown).toContain("| store | 1 | 2 | 50.0% |");
    expect(markdown).toContain("| all | 1 | 3 | 33.3% |");
  });

  it("lists only the failed cases, with both queries", () => {
    const markdown = renderMarkdown(report, options);
    expect(markdown).toContain(
      "| store-002 | How many customers do we have? | wrong-rows | `SELECT COUNT(*) FROM customers` | `SELECT COUNT(*) FROM orders \\| x` |"
    );
    expect(markdown).toContain(
      "| messy-001 | How many customers do we have? | ai-error |"
    );
    expect(markdown).not.toContain("| store-001 |");
  });

  it("says when nothing failed", () => {
    const passing = buildReport(meta, [result({})]);
    expect(renderMarkdown(passing, { secrets: [] })).toContain("None.");
  });

  it("names the files after the date, provider and model", () => {
    expect(reportBaseName({ ...meta, model: "Org/Model 2:fast" })).toBe(
      "2026-11-28-anthropic-org-model-2-fast"
    );
  });

  it("marks the context switches in the file name", () => {
    expect(
      reportBaseName({
        ...meta,
        context: { coldValues: true, notes: true, schemaContext: false },
      })
    ).toBe("2026-11-28-anthropic-claude-opus-5-5-notes-no-context");
  });

  it("states the context and prints recorded system prompts", () => {
    const markdown = renderMarkdown(
      buildReport(
        {
          ...meta,
          context: { coldValues: false, notes: true, schemaContext: true },
        },
        [result({ systemPrompt: "You write one read-only SQLite query" })]
      ),
      { secrets: [] }
    );
    expect(markdown).toContain(
      "- Context: owner notes on; comments, value hints and saved-query examples on"
    );
    expect(markdown).toContain("## System prompt: store-001");
    expect(markdown).toContain("You write one read-only SQLite query");
  });

  it("prints one summary line per set, the total and needs-notes", () => {
    expect(summaryLines(report)).toStrictEqual([
      "messy            0/1  0.0%",
      "store            1/2  50.0%",
      "all              1/3  33.3%",
      "needs-notes      0/1  0.0%",
    ]);
  });
});
