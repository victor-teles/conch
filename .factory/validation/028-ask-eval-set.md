# Validation: plan 028, ask eval set

Date: 2026-11-28. Worktree branch `t3/coach-product-critique-research`, uncommitted, on
top of `9bc93682`, while plan 026 was being built in the same worktree. Verdict:
**built and self-tested; the real-model baseline is waiting on the owner's key.**

## What was built

All under `apps/app/scripts/ask-eval/`:

| File                                                   | Role                                                                                                                                                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run.ts`                                               | CLI entry: flags, temp databases, 4 cases at a time, report files, exit code                                                                                                                  |
| `options.ts` (+ test)                                  | Pure flag parsing (`--provider`, `--model`, `--base-url`, `--db`, `--only`, `--self-test`, `--out`)                                                                                           |
| `databases.ts`                                         | Writes `store.sqlite` and `messy.sqlite` into a temp directory, opens them through `getDriver("sqlite")` from `@conch/drivers`, runs every query with `{ readOnly: true }` and `ASK_MAX_ROWS` |
| `messy-schema.ts` (+ test)                             | Seeded generator for the 40-table messy database, plus `MESSY_NOTES` for plan 029                                                                                                             |
| `eval-case.ts`                                         | `EvalCase`, `EVAL_NOW` (`2026-06-30T12:00:00Z`), known tags, `validateEvalSets`                                                                                                               |
| `cases/store.ts`, `cases/messy.ts` (+ `cases.test.ts`) | 30 store cases and 35 messy cases                                                                                                                                                             |
| `compare.ts` (+ test)                                  | Execution-accuracy comparison                                                                                                                                                                 |
| `run-case.ts` (+ test)                                 | Runs one case through the real `runAsk` and stops at the result event; `mapConcurrent`                                                                                                        |
| `report.ts` (+ test)                                   | Aggregation, Markdown and JSON reports, secret scrubbing                                                                                                                                      |
| `scripted-model.ts`                                    | Model that replies with scripted SQL and refuses the present call (self-test and tests)                                                                                                       |
| `tsconfig.json`                                        | Lets `tsgo` typecheck the harness (the app's tsconfig only includes `src/`)                                                                                                                   |

Also: the `eval:ask` script in `apps/app/package.json`, and a "Checking ask quality" section in `CONTRIBUTING.md`.

The messy database has 19 domain tables and 21 filler tables. It contains these traps:

- `amount_cents` next to major-unit `payment.amount`, `sku.list_price` and `orders_archive.total`.
- Integer status codes in `usr`, `invoice`, `support_ticket` and `acct_tx.kind`, and text statuses in `acct`, `tbl_ord_v2` and `subscription`.
- Soft deletes (`deleted_at`) on `usr`, `acct` and `tbl_ord_v2`.
- `created_at` and `paid_at` on orders, up to 9 days apart, so the two dates put some orders in different months.
- `usr`, `acct_tx` and `tbl_ord_v2`, and a stale `orders_archive` with friendlier names that duplicates the orders from before July 2025.
- `acct_members` (many-to-many), plus `usr.referred_by` and `sku_category.parent_id` (self-references).
- `is_internal` test users and accounts. An internal account ranks 4th in messy-017, which does not exclude internal accounts, and is absent from messy-035.

Stop logic: `runCase` leaves the `for await` loop at the `result` event. That closes the generator while it is suspended at `yield resultEvent(...)`, so `presentCard` never runs and no `error` event is produced. The tests assert `doGenerate` is never called. No STOP condition was hit, and `ask.ts` is unchanged.

## Done criteria

| Criterion                                                                                | Status                                                                         | Evidence                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check` and `bun run check-types` exit 0                                         | PASS for 028's files; both commands still exit 1 because of other plans' files | See the notes below this table.                                                                                                                                                                                                              |
| `eval:ask -- --self-test` scores 100% on both sets                                       | PASS                                                                           | Exit 0. See the summary below.                                                                                                                                                                                                               |
| ≥ 55 cases, ≥ 8 `needs-notes`                                                            | PASS                                                                           | 65 cases (store 30, messy 35). 11 are `needs-notes`, all messy. `cases.test.ts` asserts both counts.                                                                                                                                         |
| Harness imports `runAsk` from `@conch/agent`; no `sqlSystemPrompt` in `apps/app/scripts` | PASS                                                                           | `run-case.ts`: `import { runAsk, sqlEngine } from "@conch/agent"`. The `grep -rn "sqlSystemPrompt" apps/app/scripts` command exits 1 with no output.                                                                                         |
| Baseline report, or the note says it waits on the owner's key                            | PASS (waiting)                                                                 | `CONCH_EVAL_API_KEY` is not set in this environment. No real-model run was made. See "Baseline" below.                                                                                                                                       |
| `bun run --cwd apps/app test` passes with no real-model path                             | PASS (unit), NOT RUN (browser)                                                 | `bun run --cwd apps/app test:unit`: 161 files and 1582 tests passed, including the 6 new files (48 tests). The browser project was not run: 028 adds no browser tests and does not touch `src/mainview`. The tests use only `scriptedModel`. |
| `.factory/plans/README.md` row updated                                                   | NOT RUN                                                                        | The coordinator owns the index.                                                                                                                                                                                                              |

Notes on `bun run check` and `bun run check-types`:

- `bun run check-types -- --continue`: 14 of 15 tasks passed. The one failure is `packages/core/src/tls-options.test.ts(95,18)`, a plan 026 file.
- The app's `tsconfig.json` does not include `scripts/`, so the harness is typechecked separately: `bunx tsgo --noEmit -p apps/app/scripts/ask-eval/tsconfig.json` exits 0.
- `bun run check` fails only on formatting in plan files (the coordinator's) and in 026's files.
- `bunx oxfmt --check apps/app/scripts/ask-eval apps/app/package.json CONTRIBUTING.md` reports all files correctly formatted.
- `.oxlintrc.json` ignores `apps/app/scripts/**`. Linting the harness with the same rules and no ignore patterns leaves only 6 `import/no-relative-parent-imports` errors. They come from the plan's `cases/` subdirectory and from importing the sample generator in `src/bun`.

### Self-test output

```
$ bun run --cwd apps/app eval:ask -- --self-test
pass          store-001  …   (one line per case, 65 lines)

messy          35/35  100.0%
store          30/30  100.0%
all            65/65  100.0%
needs-notes    11/11  100.0%
```

A self-test writes no report unless you pass `--out`. A run with `--self-test --db messy --out <scratch dir>` wrote `2026-11-29-self-test-gold.{json,md}` with every section filled.

## Baseline

The baseline is the owner's to run. It needs a provider key in the environment:

```bash
export CONCH_EVAL_API_KEY=…   # provider API key; never written to a file or report
bun run --cwd apps/app eval:ask -- --provider anthropic --model claude-opus-5-5    # current default
bun run --cwd apps/app eval:ask -- --provider anthropic --model claude-haiku-5-5   # a cheaper model
```

Each run writes `.factory/evals/ask/<date>-anthropic-<model>.{json,md}`. Paste the two accuracy tables and the five most instructive failures here.

## Adaptations

- **Mock model:** `ai/test`'s `MockLanguageModelV3` cannot be resolved from `apps/app`, because bun's isolated linker does not hoist `ai` and the app does not depend on it. The harness builds the same v3 model structurally in `scripted-model.ts`, as `apps/app/src/bun/ask-service.test.ts` already does.
- **Vitest:** the `unit` project is exclude-based, so it already picks up `scripts/**/*.test.ts`. No config change was needed, and CI runs these tests through `bun run --cwd apps/app test`.
- **Typecheck:** `bun run check-types` does not cover `scripts/`. To fix that, add `&& tsgo --noEmit -p scripts/ask-eval/tsconfig.json` to the app's `check-types` script. That edit is outside 028's allowed `package.json` change, so it was not made.
- **Clock:** `CaseResult.readsClock` flags generated SQL that uses `'now'` or `CURRENT_DATE`/`CURRENT_TIMESTAMP`. The eval data is fixed at 2026-06-30 and SQLite reads the real clock, so such a query would be right in the app but scores as wrong here. The report counts these cases.
- **Status codes:** the harness timeout aborts the ask, which arrives as `CANCELLED`. It is recorded as `timeout`.
- **Extra modules:** `eval-case.ts`, `options.ts` and `scripted-model.ts` were added to keep `run.ts` to wiring.
- **Questions:** time-series questions name their bucket format (`YYYY-MM`) so formatting alone does not fail a case.
- **Unchanged:** `sample-data.ts` already takes `now`, so it was not changed. The store database is `writeSampleDatabase(path, buildSampleData(EVAL_NOW))`.

## Limits

- SQLite only. PostgreSQL and MySQL sets, refine turns and a CI job are deferred, as the plan says.
- `ordered` cases fail a model that breaks ties differently. The gold rankings were checked to have no ties within their `LIMIT`.
