import { describe, expect, it } from "vitest";

import { setPlatform } from "@/lib/platform";

import type { TableActionContext } from "./table-actions";

import { actionForKey, tableActions, typedCharacter } from "./table-actions";

const context: TableActionContext = {
  editable: true,
  hasNext: true,
  hasPrevious: false,
  hasRow: true,
  rowDeleted: false,
  unsaved: 0,
};

const press = (
  key: string,
  held: Partial<Parameters<typeof actionForKey>[0]> = {}
) => ({
  altKey: false,
  ctrlKey: false,
  key,
  metaKey: false,
  shiftKey: false,
  ...held,
});

const disabledIn = (options: Partial<TableActionContext>) =>
  tableActions({ ...context, ...options })
    .filter((action) => action.disabled)
    .map((action) => action.id);

describe("tableActions", () => {
  it("disables what cannot run yet", () => {
    expect(disabledIn({})).toStrictEqual(["save", "undo", "previous-page"]);
    expect(disabledIn({ hasNext: false, unsaved: 2 })).toStrictEqual([
      "next-page",
      "previous-page",
    ]);
  });

  it("leaves out changes on a read-only table", () => {
    expect(
      tableActions({ ...context, editable: false }).map((action) => action.id)
    ).toStrictEqual([
      "copy-value",
      "copy-row",
      "filter",
      "next-page",
      "previous-page",
      "reload",
    ]);
  });

  it("offers to keep a row marked for deletion", () => {
    const labels = tableActions({ ...context, rowDeleted: true }).map(
      (action) => action.label
    );
    expect(labels).toContain("Keep Row");
    expect(labels).not.toContain("Delete Row");
  });
});

describe("actionForKey", () => {
  it.each([
    [press("Enter"), "edit"],
    [press("Backspace"), "set-null"],
    [press("Backspace", { metaKey: true }), "toggle-delete"],
    [press("s", { metaKey: true }), "save"],
    [press("C", { metaKey: true, shiftKey: true }), "copy-row"],
    [press("Z", { metaKey: true, shiftKey: true }), null],
    [press("s", { ctrlKey: true }), null],
    [press("a"), null],
  ])("maps %o to %s", (event, action) => {
    expect(actionForKey(event)).toBe(action);
  });
});

describe("typedCharacter", () => {
  it.each([
    [press("a"), "a"],
    [press("A", { shiftKey: true }), "A"],
    [press(" "), null],
    [press("F2"), null],
    [press("a", { metaKey: true }), null],
  ])("reads %o as %s", (event, character) => {
    expect(typedCharacter(event)).toBe(character);
  });
});

describe("actionForKey on Windows", () => {
  it.each([
    [press("s", { ctrlKey: true }), "save"],
    [press("X", { ctrlKey: true, shiftKey: true }), "toggle-delete"],
    [press("C", { ctrlKey: true, shiftKey: true }), "copy-row"],
    [press("Backspace"), "set-null"],
    [press("x", { ctrlKey: true }), null],
    [press("s", { metaKey: true }), null],
    [press("Backspace", { altKey: true }), null],
    [press("s", { altKey: true, ctrlKey: true }), null],
  ])("maps %o to %s", (event, action) => {
    setPlatform("windows");
    expect(actionForKey(event)).toBe(action);
  });
});
