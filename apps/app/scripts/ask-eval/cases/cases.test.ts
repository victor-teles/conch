import { describe, expect, it } from "vitest";

import type { CheckableCase, CheckableSet, EvalCase } from "../eval-case.ts";

import { validateEvalSets } from "../eval-case.ts";
import { MESSY_CASES } from "./messy.ts";
import { STORE_CASES } from "./store.ts";

const SETS = [STORE_CASES, MESSY_CASES];

const tagged = (tag: string): EvalCase[] =>
  SETS.flatMap((set) => set.cases).filter((evalCase) =>
    evalCase.tags.some((value) => value === tag)
  );

describe("eval cases", () => {
  it("have unique ids, known tags and gold SQL the guard accepts", () => {
    expect(validateEvalSets(SETS)).toStrictEqual([]);
  });

  it("hold at least 55 cases, 8 of them needing notes", () => {
    const total = SETS.reduce((sum, set) => sum + set.cases.length, 0);
    expect(total).toBeGreaterThanOrEqual(55);
    expect(tagged("needs-notes").length).toBeGreaterThanOrEqual(8);
    expect(
      tagged("needs-notes").filter(({ id }) => !id.startsWith("messy-"))
    ).toStrictEqual([]);
  });
});

const setOf = (...cases: CheckableCase[]): CheckableSet => ({
  cases,
  database: "store",
});

describe("validateEvalSets", () => {
  const base: CheckableCase = {
    compare: "set",
    goldSql: "SELECT 1",
    id: "store-900",
    question: "One?",
    tags: ["count"],
  };

  it("reports duplicate ids and ids from the wrong set", () => {
    expect(
      validateEvalSets([setOf(base, base, { ...base, id: "messy-900" })])
    ).toStrictEqual([
      "store-900: duplicate id",
      'messy-900: id must start with "store-"',
    ]);
  });

  it("reports unknown tags, an ordered case without ORDER BY and refused SQL", () => {
    const problems = validateEvalSets([
      setOf(
        { ...base, tags: ["vibes"] },
        { ...base, compare: "ordered", id: "store-901" },
        { ...base, goldSql: "DROP TABLE customers", id: "store-902" },
        { ...base, id: "store-903", question: " " }
      ),
    ]);
    expect(problems).toContain('store-900: unknown tag "vibes"');
    expect(problems).toContain("store-901: an ordered case needs ORDER BY");
    expect(problems).toContainEqual(
      expect.stringMatching(/^store-902: gold SQL is refused/)
    );
    expect(problems).toContain("store-903: question is empty");
  });
});
