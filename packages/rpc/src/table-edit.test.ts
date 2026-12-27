import { describe, expect, it } from "vitest";

import { MAX_ROW_CHANGES, PrepareRowChangesRequest } from "./table-edit.ts";

const accepts = (changes: unknown) =>
  PrepareRowChangesRequest.safeParse({ changes, pageId: "p1" }).success;

const insert = { kind: "insert", values: {} };

describe("row changes request", () => {
  it("accepts one change per row plus any number of new rows", () => {
    expect(
      accepts([
        { kind: "update", rowIndex: 0, values: { status: null } },
        { kind: "delete", rowIndex: 1 },
        insert,
        insert,
      ])
    ).toBeTruthy();
  });

  it.each([
    ["nothing to save", []],
    [
      "too many changes",
      Array.from({ length: MAX_ROW_CHANGES + 1 }, () => insert),
    ],
    [
      "a row changed twice",
      [
        { kind: "update", rowIndex: 0, values: { status: "a" } },
        { kind: "delete", rowIndex: 0 },
      ],
    ],
    ["a value that isn't text", [{ kind: "insert", values: { id: 5 } }]],
    ["a row index below zero", [{ kind: "delete", rowIndex: -1 }]],
  ])("refuses %s", (_label, changes) => {
    expect(accepts(changes)).toBeFalsy();
  });
});
