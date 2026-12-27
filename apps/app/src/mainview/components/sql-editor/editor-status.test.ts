import { describe, expect, it } from "vitest";

import { editorStatus, transactionSummary } from "./editor-status";

const transaction = (statements: number, changedRows: number) =>
  transactionSummary({
    changedRows,
    startedAt: "2026-12-01T00:00:00.000Z",
    statements,
  });

describe("transaction summary", () => {
  it.each([
    [0, 0, "Nothing changed yet"],
    [1, 0, "1 statement not saved yet"],
    [2, 1200, "2 statements, 1200 rows not saved yet"],
  ])("describes %i statements and %i rows", (statements, rows, text) => {
    expect(transaction(statements, rows)).toBe(text);
  });
});

describe("editor status", () => {
  it.each([
    [{ isLeaving: true, isRunning: false, notice: "Copied" }, "roll it back"],
    [{ isLeaving: false, isRunning: true, notice: "Copied" }, "Running"],
    [{ isLeaving: false, isRunning: false, notice: "Copied" }, "Copied"],
  ])("puts what matters most first in %o", (input, text) => {
    expect(editorStatus(input)).toContain(text);
  });

  it("is quiet when nothing happens", () => {
    expect(
      editorStatus({ isLeaving: false, isRunning: false, notice: null })
    ).toBe("");
  });
});
