import { describe, expect, it } from "vitest";

import { setPlatform } from "@/lib/platform";

import { moveCell, nextCell } from "./grid-cursor";

const size = { columns: 3, rows: 4 };
const at = (row: number, column: number) => ({ column, row });
const press = (key: string, metaKey = false) => ({ key, metaKey });

describe("grid cursor", () => {
  it.each([
    ["ArrowDown", false, at(2, 1)],
    ["ArrowDown", true, at(3, 1)],
    ["ArrowUp", true, at(0, 1)],
    ["ArrowLeft", false, at(1, 0)],
    ["ArrowRight", true, at(1, 2)],
    ["Home", false, at(1, 0)],
    ["End", false, at(1, 2)],
    ["PageDown", false, at(3, 1)],
    ["PageUp", false, at(0, 1)],
  ])("moves with %s (⌘ %s)", (key, meta, expected) => {
    expect(moveCell(at(1, 1), press(key, meta), size)).toStrictEqual(expected);
  });

  it("stays inside the grid and ignores other keys", () => {
    expect(moveCell(at(0, 0), press("ArrowUp"), size)).toStrictEqual(at(0, 0));
    expect(moveCell(at(0, 0), press("a"), size)).toBeNull();
  });

  it("goes to the next cell across rows", () => {
    expect(nextCell(at(0, 2), 1, size)).toStrictEqual(at(1, 0));
    expect(nextCell(at(1, 0), -1, size)).toStrictEqual(at(0, 2));
    expect(nextCell(at(3, 2), 1, size)).toStrictEqual(at(3, 2));
    expect(nextCell(at(0, 0), -1, size)).toStrictEqual(at(0, 0));
  });
});

describe("grid cursor on Windows", () => {
  it("jumps to the edge with Ctrl", () => {
    setPlatform("windows");
    const down = { ctrlKey: true, key: "ArrowDown", metaKey: false };
    expect(moveCell(at(1, 1), down, size)).toStrictEqual(at(3, 1));
    expect(moveCell(at(1, 1), press("ArrowDown", true), size)).toStrictEqual(
      at(2, 1)
    );
  });
});
