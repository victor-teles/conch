import { describe, expect, it } from "vitest";

import type { KeyChord } from "@/lib/accelerator";

import { heldModifiers, recordKeys } from "./recorded-keys";

const chord = (code: string, held: Partial<KeyChord> = {}): KeyChord => ({
  altKey: false,
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...held,
});

describe("recordKeys", () => {
  it.each([
    [chord("KeyK", { altKey: true, ctrlKey: true }), "Control+Option+K"],
    [chord("Space", { altKey: true, shiftKey: true }), "Option+Shift+Space"],
    [chord("Digit1", { metaKey: true, shiftKey: true }), "Shift+Command+1"],
    [chord("F5"), "F5"],
    [chord("ArrowUp", { metaKey: true }), "Command+Up"],
    [chord("Enter", { ctrlKey: true }), "Control+Return"],
    [chord("KeyA"), "A"],
  ])("turns %o into %s", (event, accelerator) => {
    expect(recordKeys(event)).toStrictEqual({ accelerator, kind: "combo" });
  });

  it("only notes the modifiers while a lone modifier is down", () => {
    expect(
      recordKeys(chord("MetaLeft", { metaKey: true, shiftKey: true }))
    ).toStrictEqual({ kind: "held", modifiers: ["Shift", "Command"] });
    expect(recordKeys(chord("ShiftRight"))).toStrictEqual({
      kind: "held",
      modifiers: [],
    });
  });

  it.each(["Backquote", "Backspace", "F13", "NumpadAdd", ""])(
    "can't record %j",
    (code) => {
      expect(recordKeys(chord(code, { ctrlKey: true }))).toStrictEqual({
        kind: "unsupported",
      });
    }
  );
});

describe("heldModifiers", () => {
  it("lists modifiers in menu order", () => {
    expect(
      heldModifiers(
        chord("KeyK", {
          altKey: true,
          ctrlKey: true,
          metaKey: true,
          shiftKey: true,
        })
      )
    ).toStrictEqual(["Control", "Option", "Shift", "Command"]);
  });
});
