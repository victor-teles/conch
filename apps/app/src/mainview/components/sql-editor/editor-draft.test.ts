import { describe, expect, it } from "vitest";

import { readDraft, withOpenedSql, writeDraft } from "./editor-draft";

describe("editor drafts", () => {
  it("keeps one draft per connection", () => {
    writeDraft("a", "SELECT 1");
    expect(readDraft("a")).toBe("SELECT 1");
    expect(readDraft("b")).toBe("");
  });

  it("returns to the draft when nothing was opened", () => {
    expect(withOpenedSql("SELECT 1", "  ")).toStrictEqual({
      cursor: 8,
      text: "SELECT 1",
    });
  });

  it("starts an empty editor with the opened SQL", () => {
    expect(withOpenedSql("", "SELECT 2\n")).toStrictEqual({
      cursor: 8,
      text: "SELECT 2",
    });
  });

  it.each(["SELECT 1", "SELECT 1;\n"])("adds SQL below %j", (draft) => {
    const { cursor, text } = withOpenedSql(draft, "SELECT 2");
    expect(text).toBe("SELECT 1;\n\nSELECT 2");
    expect(cursor).toBe(text.length);
  });

  it("goes to SQL the draft already holds", () => {
    const draft = "SELECT 1;\n\nSELECT 2";
    expect(withOpenedSql(draft, "SELECT 1")).toStrictEqual({
      cursor: 8,
      text: draft,
    });
  });
});
