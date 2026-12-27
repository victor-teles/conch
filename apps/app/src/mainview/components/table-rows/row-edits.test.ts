import { describe, expect, it } from "vitest";

import type { EditEvent, EditState } from "./row-edits";

import {
  changeCount,
  changesOf,
  editReducer,
  editsOfRow,
  emptyEdits,
  rowCountOf,
  rowStatus,
} from "./row-edits";

const after = (...events: EditEvent[]): EditState => {
  let state = emptyEdits(2);
  for (const event of events) {
    state = editReducer(state, event);
  }
  return state;
};

const set = (
  row: number,
  value: string | null,
  original: string | null = "new"
): EditEvent => ({ column: "status", original, row, type: "set", value });

describe("row edits", () => {
  it("collects every kind of change for one save", () => {
    const state = after(
      set(0, "paid"),
      { row: 1, type: "toggle-delete" },
      { type: "add" },
      set(2, null, null)
    );
    expect(changesOf(state)).toStrictEqual([
      { kind: "update", rowIndex: 0, values: { status: "paid" } },
      { kind: "delete", rowIndex: 1 },
      { kind: "insert", values: { status: null } },
    ]);
    expect(changeCount(state)).toBe(3);
    expect(rowCountOf(state)).toBe(3);
    expect([0, 1, 2].map((row) => rowStatus(state, row))).toStrictEqual([
      "edited",
      "deleted",
      "added",
    ]);
  });

  it("drops an edit that puts the loaded value back", () => {
    const state = after(set(0, "paid"), set(0, "new"));
    expect(changesOf(state)).toStrictEqual([]);
    expect(rowStatus(state, 0)).toBe("clean");
  });

  it("tells NULL from empty text", () => {
    expect(changesOf(after(set(0, "", null)))).toStrictEqual([
      { kind: "update", rowIndex: 0, values: { status: "" } },
    ]);
    expect(changesOf(after(set(0, null, null)))).toStrictEqual([]);
  });

  it("forgets edits to a row that is then deleted, and restores it", () => {
    const deleted = after(set(0, "paid"), { row: 0, type: "toggle-delete" });
    expect(changesOf(deleted)).toStrictEqual([{ kind: "delete", rowIndex: 0 }]);
    const restored = editReducer(deleted, { row: 0, type: "toggle-delete" });
    expect(changesOf(restored)).toStrictEqual([]);
  });

  it("removes a new row instead of deleting it, and keeps the others' ids", () => {
    const state = after(
      { type: "add" },
      { type: "add" },
      { row: 2, type: "toggle-delete" },
      { type: "add" }
    );
    expect(state.present.added.map((row) => row.id)).toStrictEqual([2, 3]);
  });

  it("undoes one change at a time", () => {
    const changed = after(set(0, "paid"), set(0, "void"), { type: "add" });
    const undo = { type: "undo" } as const;
    const once = editReducer(changed, undo);
    expect(rowCountOf(once)).toBe(2);
    const twice = editReducer(once, undo);
    expect(editsOfRow(twice, 0)).toStrictEqual({ status: "paid" });
    const all = editReducer(twice, undo);
    expect(changeCount(all)).toBe(0);
    expect(editReducer(all, undo)).toBe(all);
  });

  it("starts over on a new page", () => {
    const state = editReducer(after(set(0, "paid")), {
      loaded: 5,
      type: "reset",
    });
    expect(state).toStrictEqual(emptyEdits(5));
    expect(editsOfRow(state, 0)).toBeNull();
  });
});
