import { describe, expect, it, vi } from "vitest";

import { createClipboardOffer } from "./clipboard-offer.ts";
import {
  createWindowsClipboardFormats,
  PRIVATE_WINDOWS_FORMATS,
} from "./windows-clipboard.ts";

const clipboardWith = (present: readonly string[]) => {
  const names: string[] = [];
  return {
    isAvailable: (format: number) => present.includes(names[format - 1] ?? ""),
    registerFormat: (name: string) => names.push(name),
  };
};

const offerFrom = (formats: () => string[] | null) => {
  const readText = vi.fn(() => "42");
  const offer = createClipboardOffer({
    enabled: () => true,
    formats,
    readText,
  });
  return { offer: offer(), readText };
};

describe("createWindowsClipboardFormats", () => {
  it("lets ordinary text through", () => {
    const formats = createWindowsClipboardFormats(clipboardWith([]));
    expect(formats()).toStrictEqual([]);
    expect(offerFrom(formats).offer).toStrictEqual({
      kind: "integer",
      value: "42",
    });
  });

  it.each(PRIVATE_WINDOWS_FORMATS)("never reads an item marked %s", (name) => {
    const formats = createWindowsClipboardFormats(clipboardWith([name]));
    const { offer, readText } = offerFrom(formats);
    expect(offer).toBeNull();
    expect(readText).not.toHaveBeenCalled();
  });

  it("never reads when a marker cannot be checked", () => {
    const formats = createWindowsClipboardFormats({
      isAvailable: () => false,
      registerFormat: () => 0,
    });
    expect(formats()).toBeNull();
    expect(offerFrom(formats).readText).not.toHaveBeenCalled();
  });
});
