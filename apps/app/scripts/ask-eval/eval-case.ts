import { assertReadOnly } from "@conch/agent";

export const EVAL_NOW = new Date("2026-06-30T12:00:00Z");

export const EVAL_DATABASES = ["store", "messy"] as const;

export type EvalDatabaseName = (typeof EVAL_DATABASES)[number];

export const KNOWN_TAGS = [
  "aggregate",
  "archive",
  "count",
  "internal",
  "join",
  "legacy-name",
  "many-to-many",
  "money",
  "needs-notes",
  "ranking",
  "self-join",
  "soft-delete",
  "status-code",
  "subquery",
  "time",
] as const;

export type EvalTag = (typeof KNOWN_TAGS)[number];

export interface EvalCase {
  id: string;
  question: string;
  goldSql: string;
  compare: "set" | "ordered";
  tags: readonly EvalTag[];
  note?: string;
}

export interface EvalSet {
  database: EvalDatabaseName;
  cases: readonly EvalCase[];
}

export interface CheckableCase extends Omit<EvalCase, "tags"> {
  tags: readonly string[];
}

export interface CheckableSet {
  database: EvalDatabaseName;
  cases: readonly CheckableCase[];
}

const TAGS: ReadonlySet<string> = new Set(KNOWN_TAGS);

const caseProblems = (set: CheckableSet, evalCase: CheckableCase): string[] => {
  const problems: string[] = [];
  if (!evalCase.id.startsWith(`${set.database}-`)) {
    problems.push(`${evalCase.id}: id must start with "${set.database}-"`);
  }
  if (evalCase.question.trim() === "") {
    problems.push(`${evalCase.id}: question is empty`);
  }
  for (const tag of evalCase.tags) {
    if (!TAGS.has(tag)) {
      problems.push(`${evalCase.id}: unknown tag "${tag}"`);
    }
  }
  if (
    evalCase.compare === "ordered" &&
    !/\border\s+by\b/i.test(evalCase.goldSql)
  ) {
    problems.push(`${evalCase.id}: an ordered case needs ORDER BY`);
  }
  const verdict = assertReadOnly(evalCase.goldSql, "sqlite");
  if (!verdict.ok) {
    problems.push(`${evalCase.id}: gold SQL is refused (${verdict.reason})`);
  }
  return problems;
};

export const validateEvalSets = (sets: readonly CheckableSet[]): string[] => {
  const seen = new Set<string>();
  const problems: string[] = [];
  for (const set of sets) {
    for (const evalCase of set.cases) {
      if (seen.has(evalCase.id)) {
        problems.push(`${evalCase.id}: duplicate id`);
      }
      seen.add(evalCase.id);
      problems.push(...caseProblems(set, evalCase));
    }
  }
  return problems;
};
