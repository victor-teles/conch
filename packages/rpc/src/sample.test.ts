import { describe, expect, it } from "vitest";

import {
  SAMPLE_CONNECTION_ID,
  SAMPLE_QUESTIONS,
  sampleQuestionOf,
} from "./sample.ts";

describe("sampleQuestionOf", () => {
  it.each(SAMPLE_QUESTIONS)("recognizes %s", (question) => {
    expect(sampleQuestionOf(SAMPLE_CONNECTION_ID, question)).toBe(question);
  });

  it("ignores case, spacing and the closing mark", () => {
    expect(sampleQuestionOf(SAMPLE_CONNECTION_ID, " orders  BY status? ")).toBe(
      "Orders by status"
    );
  });

  it("matches neither another question nor another database", () => {
    expect(
      sampleQuestionOf(SAMPLE_CONNECTION_ID, "Orders by country")
    ).toBeNull();
    expect(sampleQuestionOf("conn-1", "Orders by status")).toBeNull();
  });
});
