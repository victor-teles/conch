# Plan 028: Measure ask accuracy with a repeatable eval set

> **Executor instructions**: Deliver the stated outcome within scope. Adapt routine
> implementation details to current code, preserve the listed contracts, and run
> the relevant acceptance checks. Fix task-caused failures and recheck affected
> behavior. Escalate only the material conditions below. Update the plan's status
> in `.factory/plans/README.md` unless the coordinator owns that index.
>
> **Drift check**: Compare
> `git diff --stat 9bc93682 -- packages/agent/src apps/app/src/bun/sample-data.ts apps/app/src/bun/sample-database.ts apps/app/scripts apps/app/package.json`
> and `git status --short` with the recorded current state. Reconcile routine
> drift; pause if `runAsk`'s signature or `AskEvent` changed.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none
- **Category**: tests
- **Planned at**: commit `9bc93682`, 2026-11-28 (clean tree)

## Why this matters

The ask is the product, and nothing measures whether its answers are right.
The repo has no eval set: a prompt change, a new default model or a schema
formatter change ships on the strength of a few manual asks. Published results
put the best text-to-SQL systems at roughly 73–76% on BIRD and far lower on
messy real schemas, and the complaint users repeat is a confident wrong number.
This plan builds a small harness that runs fixed questions through the real
`runAsk` pipeline against two seeded databases, compares each result with a
gold query's result, and writes a report. Plan 029 (better context) and plan
030 (default models) both use its numbers.

## Current state

- `packages/agent/src/ask.ts` — `runAsk(prompt, ports, signal, refine?)` is an
  async generator of `AskEvent`s over injected `AskPorts`:

  ```ts
  export interface AskPorts {
    model: LanguageModel;
    loadSchema(): Promise<SchemaInfo>;
    execute(
      sql: string,
      signal: AbortSignal,
      params?: BindValue[]
    ): Promise<TabularResult>;
    engine: QueryEngine;
    connectionLabel: string;
    redact: RedactOptions;
    now(): Date;
  }
  ```

  Events in order: `phase` (schema), `phase` (sql), `sqlDelta`…, `sqlDone`
  (`{ sql, dialect, lines }`), `phase` (run), possibly `sqlReset` + repeats
  (up to 2 repairs), then the result event built by `resultEvent(outcome)` in
  `packages/agent/src/run-query.ts`, then `phase` (present) and `card`.
  The `present` step is a second model call; the harness does not need it.

- `packages/agent/src/sql-engine.ts` — `sqlEngine(dialect)` builds the
  `QueryEngine` for a SQL dialect. `packages/agent/src/ai-model.ts` —
  `createAIModel(settings, modelId)` for `openai | anthropic | google |
openrouter | local`.
- `apps/app/src/bun/ask-ports.ts` — `sqlRunner` shows how the app executes:
  `pool.execute(sql, ASK_MAX_ROWS, database, signal, { readOnly: true })`.
- `apps/app/src/bun/sample-data.ts` (pure, seeded generator; `SAMPLE_SCHEMA`
  has `customers`, `products`, `orders`, `order_items`) and
  `apps/app/src/bun/sample-database.ts` (`writeSampleDatabase(filePath, data)`
  using `bun:sqlite`). `buildSampleData(now: Date)` (line 195) already takes
  its "today" as an argument, so the eval can pass a fixed date.
- `@conch/drivers-sqlite` provides the SQLite driver (`getDriver("sqlite")`
  from `@conch/drivers`).
- `apps/app/scripts/` holds bun scripts (`audit-contrast.ts` is the exemplar: a
  script that reads project data and writes a report).
- Agent tests use the `ai/test` mock model (`packages/agent/src/*.test.ts`).
- `.factory/evals/` is the workspace location for persisted eval results.

## Commands you will need

| Purpose            | Command                                                                | Expected on success       |
| ------------------ | ---------------------------------------------------------------------- | ------------------------- |
| Typecheck          | `bun run check-types`                                                  | exit 0                    |
| Lint + format      | `bun run check`                                                        | exit 0                    |
| Harness unit tests | `bun run --cwd apps/app test:unit scripts/ask-eval`                    | all pass                  |
| Self-test          | `bun run --cwd apps/app eval:ask -- --self-test`                       | 100% on both sets, exit 0 |
| Real run           | `bun run --cwd apps/app eval:ask -- --provider anthropic --model <id>` | report written            |

The real run reads an AI provider API key from the environment variable
`CONCH_EVAL_API_KEY` (credential type: provider API key; never written to a
file, a report or a log). If the app's vitest config does not pick up tests
under `scripts/`, place the pure modules where it does and say so in the
report.

## Implementation rules relevant to this plan

- TypeScript strict; no `any`; no unsafe casts; no comments unless the _why_
  is non-obvious.
- Pure logic (result comparison, report formatting, case validation) lives in
  its own modules with `*.test.ts` beside them. The script file only wires.
- The harness must call the real `runAsk`. Do not copy the prompt or the
  pipeline into the harness.
- Keep `@conch/core` and driver imports out of `apps/app/src/bun/index.ts`;
  this plan does not touch that file.
- The eval is not a CI gate. It never runs in `bun run test` with a real model.

## Design

Files under `apps/app/scripts/ask-eval/`:

| File                   | Role                                                                  |
| ---------------------- | --------------------------------------------------------------------- |
| `run.ts`               | CLI entry: parse flags, build databases, run cases, write the report  |
| `databases.ts`         | Builds the two SQLite files in a temp directory                       |
| `messy-schema.ts`      | Pure, seeded generator for the "messy" database                       |
| `cases/store.ts`       | ~30 cases on the sample store                                         |
| `cases/messy.ts`       | ~30 cases on the messy database                                       |
| `compare.ts` (+ test)  | Result comparison                                                     |
| `report.ts` (+ test)   | JSON and Markdown report                                              |
| `run-case.ts` (+ test) | Runs one case through `runAsk` with ports; testable with a mock model |

**Databases** — both seeded and built with a fixed date
(`2026-06-30T12:00:00Z`), which is also what `ports.now()` returns, so
"last month" has one right answer.

1. `store`: the existing sample data.
2. `messy`: about 40 tables that look like a real product database. It must
   contain the traps that break text-to-SQL:
   - amounts in minor units (`amount_cents`) next to amounts in major units;
   - status stored as integer codes in one table and as strings in another;
   - soft deletes (`deleted_at`) that a correct answer must exclude;
   - two plausible date columns (`created_at`, `paid_at`) where only one is
     right for "revenue";
   - abbreviated and legacy names (`usr`, `acct_tx`, `tbl_ord_v2`) and a
     near-duplicate table (`orders_archive`);
   - a many-to-many join table and a self-referencing table;
   - test accounts flagged by `is_internal`.

**Case shape**:

```ts
interface EvalCase {
  id: string; // "store-012"
  question: string;
  goldSql: string;
  compare: "set" | "ordered"; // ordered only when the question asks for a ranking
  tags: readonly string[]; // "join", "time", "money", "soft-delete", "needs-notes", …
  note?: string; // why this case exists
}
```

About 8 of the messy cases carry the tag `needs-notes`: they cannot be answered
from names alone (for example "active customers" means status code 2 and
`is_internal = 0`). They are expected to fail now and are plan 029's target.
Export a `MESSY_NOTES` string (the facts a database owner would write down) for
plan 029 to pass in; this plan does not use it.

**Comparison** (`compare.ts`): execution accuracy. Run the gold SQL and the
generated SQL; a case passes when the two results hold the same rows.

- Column names are ignored. Columns are matched by position after trying every
  permutation only when the column counts are equal and at most 6; otherwise
  the counts must match in order.
- Numbers compare with a relative tolerance of 1e-6; `null` equals `null`;
  dates compare as ISO strings; strings compare exactly after trimming.
- `set`: row order ignored (multiset). `ordered`: row order must match.
- A generated result with extra columns fails. Record this as its own failure
  kind (`extra-columns`) so the report can show how often it is the only
  difference.

**Run** (`run-case.ts`): build `AskPorts` with the SQLite pool
(`readOnly: true`), `sqlEngine("sqlite")`, the chosen model, redaction off.
Iterate `runAsk` and stop the generator after the result event (abort the
signal), so the present call is not made. Record per case: pass or fail kind
(`wrong-rows`, `extra-columns`, `guard-refused`, `query-failed`, `ai-error`,
`timeout`), the generated SQL, repair count (`sqlReset` events), milliseconds to
the first `sqlDelta`, and total milliseconds. Run 4 cases at a time.

**Report**: `.factory/evals/ask/<YYYY-MM-DD>-<provider>-<model>.json` and a
Markdown twin with: accuracy per database, accuracy per tag, median and p90
time to first SQL token, median total time, repair rate, and a table of failed
cases with question, kind, gold SQL and generated SQL. The report names the
git SHA. It never contains the API key.

**CLI**: `--provider`, `--model`, `--base-url` (local), `--db store|messy|all`,
`--only <id>`, `--self-test`, `--out <dir>`. `--self-test` uses an `ai/test`
mock model that returns each case's gold SQL, which must score 100% and proves
the databases, the cases and the comparison agree with each other.

## Scope

**In scope**:

- `apps/app/scripts/ask-eval/**` (create)
- `apps/app/package.json` — add the script `"eval:ask": "bun run scripts/ask-eval/run.ts"`
- `apps/app/src/bun/sample-data.ts` — only to accept a fixed "today" if it
  does not already; behaviour for the app must not change
- `.factory/evals/ask/` (reports), `.factory/validation/028-ask-eval-set.md`
- `CONTRIBUTING.md` — a short "Checking ask quality" section

**Out of scope**:

- Any change to prompts, the schema formatter or the pipeline (plan 029).
- MongoDB and Redis asks. PostgreSQL and MySQL dialect runs (SQLite only for
  now; note it as a limit).
- CI wiring.

## Git workflow

- Feature branch (`feat/028-ask-eval`, or the operator's current branch).
- Commit only if authorized: `Add an ask eval set and harness (plan 028)`.
- Do not push or open a PR unless instructed.

## Steps

### Step 1: Databases and cases

Write `messy-schema.ts`, `databases.ts` and both case files. Every gold query
must return at least one row and must be deterministic (add `ORDER BY` with a
tie-breaker wherever `compare` is `ordered`).

### Step 2: Compare, report, run-case, with tests

### Step 3: CLI and self-test

**Evidence**: `bun run --cwd apps/app eval:ask -- --self-test` → both sets at
100%, exit 0.

### Step 4: Baseline

If `CONCH_EVAL_API_KEY` is available, run the eval for the current default
model of one provider and one cheaper model of the same provider, and commit
neither key nor raw provider output. Write
`.factory/validation/028-ask-eval-set.md` with the two summary tables and the
five most instructive failures. If no key is available, record that the
baseline is the owner's to run and give the exact command.

## Test plan

- `compare.test.ts`: identical results; permuted columns; float noise within
  and beyond tolerance; set vs ordered; extra column; empty results; nulls.
- `report.test.ts`: per-tag aggregation, percentiles, no secret in the output
  (pass a fake key through the options and assert it is absent).
- `run-case.test.ts` with the `ai/test` mock model: a passing case; a wrong
  query; a query the guard refuses; a query that fails then is repaired (one
  `sqlReset`), and that the present step is never called.
- A test that validates every case: unique ids, known tags, gold SQL passes
  `assertReadOnly`.

## Done criteria

- [ ] `bun run check` and `bun run check-types` exit 0
- [ ] `bun run --cwd apps/app eval:ask -- --self-test` scores 100% on both sets
- [ ] At least 55 cases in total, at least 8 tagged `needs-notes`
- [ ] The harness imports `runAsk` from `@conch/agent`; `grep -rn "sqlSystemPrompt" apps/app/scripts` returns nothing
- [ ] A baseline report exists under `.factory/evals/ask/`, or the validation
      note states it is waiting on the owner's key with the command to run
- [ ] `bun run --cwd apps/app test` still passes and takes no real-model path
- [ ] `.factory/plans/README.md` row updated

## STOP conditions

- `runAsk` cannot be stopped after the result event without the generator
  reporting an error that the harness cannot tell apart from a real failure.
  Report the event sequence; do not change `ask.ts` in this plan.
- The sample generator cannot take a fixed date without changing what the app
  writes for real users.

## Maintenance notes

- When a real user reports a wrong answer, add it here as a case first, then
  fix it.
- Scores from different models are comparable only on the same git SHA and the
  same case files; the report records both.
- Deferred: PostgreSQL and MySQL dialect sets (run against
  `infra/docker-compose.yaml`), refine-turn cases, and a CI job that runs the
  self-test.
