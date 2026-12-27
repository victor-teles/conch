import { describe, expect, it } from "vitest";

import { statementsToRun } from "./current-statement";

const TEXT = "SELECT 1;\n\nUPDATE t SET a = 2;\nSELECT 3";

const run = (from: number, to = from) =>
  statementsToRun({ from, text: TEXT, to }, "postgresql").map(
    ({ text }) => text
  );

describe("statements to run", () => {
  it("runs the statement the cursor is in", () => {
    expect(run(TEXT.indexOf("a = 2"))).toStrictEqual(["UPDATE t SET a = 2"]);
  });

  it("runs every statement in the selection", () => {
    expect(run(0, TEXT.indexOf("SELECT 3"))).toStrictEqual([
      "SELECT 1",
      "UPDATE t SET a = 2",
    ]);
  });

  it("runs only the selected part of a statement", () => {
    expect(run(0, "SELECT".length)).toStrictEqual(["SELECT"]);
  });

  it("has nothing to run in an empty editor", () => {
    expect(
      statementsToRun({ from: 0, text: "", to: 0 }, "postgresql")
    ).toStrictEqual([]);
  });
});
