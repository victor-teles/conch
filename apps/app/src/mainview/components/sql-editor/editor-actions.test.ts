import { describe, expect, it } from "vitest";

import { setPlatform } from "@/lib/platform";

import { editorActions, editorKey } from "./editor-actions";

const press = (key: string, held: Partial<KeyboardEvent> = {}) =>
  editorKey({
    altKey: false,
    ctrlKey: false,
    key,
    metaKey: true,
    shiftKey: false,
    ...held,
  });

const enabled = (isRunning: boolean, hasTransaction: boolean) =>
  editorActions({ hasTransaction, isRunning })
    .filter(({ disabled }) => !disabled)
    .map(({ id }) => id);

describe("editor actions", () => {
  it("offers Commit and Roll Back only in a transaction", () => {
    expect(enabled(false, false)).toStrictEqual([
      "run",
      "run-all",
      "format",
      "copy",
    ]);
    expect(enabled(false, true)).toStrictEqual([
      "run",
      "run-all",
      "commit",
      "roll-back",
      "format",
      "copy",
    ]);
  });

  it("only stops while a statement runs", () => {
    expect(enabled(true, true)).toStrictEqual(["stop", "format", "copy"]);
  });
});

describe("editor keys", () => {
  it.each([
    ["Enter", {}, { id: "run", kind: "action" }],
    ["Enter", { shiftKey: true }, { id: "run-all", kind: "action" }],
    ["F", { shiftKey: true }, { id: "format", kind: "action" }],
    ["s", {}, { id: "commit", kind: "action" }],
    [".", {}, { id: "stop", kind: "action" }],
    ["k", {}, { kind: "menu" }],
    ["2", {}, { index: 1, kind: "result" }],
  ])("maps ⌘%s with %o", (key, held, action) => {
    expect(press(key, held)).toStrictEqual(action);
  });

  it.each([
    ["Enter", { metaKey: false }],
    ["Enter", { altKey: true }],
    ["s", { ctrlKey: true }],
    ["a", {}],
  ])("leaves %s with %o to the editor", (key, held) => {
    expect(press(key, held)).toBeNull();
  });
});

describe("editor keys on Windows", () => {
  const CTRL = { ctrlKey: true, metaKey: false };

  it("runs with Ctrl and leaves AltGr and the Windows key alone", () => {
    setPlatform("windows");
    expect(press("Enter", CTRL)).toStrictEqual({ id: "run", kind: "action" });
    expect(press("F", { ...CTRL, shiftKey: true })).toStrictEqual({
      id: "format",
      kind: "action",
    });
    expect(press("2", { ...CTRL, altKey: true })).toBeNull();
    expect(press("Enter")).toBeNull();
  });
});
