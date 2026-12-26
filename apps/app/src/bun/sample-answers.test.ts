import { assertReadOnly } from "@conch/agent";
import { CardSpec, SAMPLE_QUESTIONS } from "@conch/rpc";
import { describe, expect, it } from "vitest";

import { sampleAnswer } from "./sample-answers.ts";

describe("sampleAnswer", () => {
  it.each(SAMPLE_QUESTIONS)(
    "has a read-only, valid answer for %s",
    (question) => {
      const { spec, sql } = sampleAnswer(question);
      expect(assertReadOnly(sql, "sqlite")).toMatchObject({ ok: true });
      expect(CardSpec.safeParse(spec).success).toBeTruthy();
      expect(spec?.subtitle).toContain("prepared example");
    }
  );
});
