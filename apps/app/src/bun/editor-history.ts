import type { CardSpec, EditorOutcome, RecentAsk } from "@conch/rpc";

import { inferCardSpec } from "@conch/agent";
import { CARD_SPEC_VERSION, MAX_RAW_SQL, sqlPrompt } from "@conch/rpc";

interface FinishedStatement {
  askedAt: Date;
  connectionId: string;
  database: string | null;
  dialect: RecentAsk["dialect"];
  id: string;
  outcome: EditorOutcome;
  sql: string;
}

const specOf = (outcome: EditorOutcome, sql: string): CardSpec | null => {
  const prompt = sqlPrompt(sql);
  switch (outcome.kind) {
    case "rows": {
      return inferCardSpec(outcome.result, { prompt, sql });
    }
    case "changed": {
      return {
        formats: {},
        title: prompt.slice(0, 80),
        version: CARD_SPEC_VERSION,
        view: { kind: "table" },
      };
    }
    default: {
      return null;
    }
  }
};

// What History keeps of a statement that ran. Never its rows.
export const recentStatement = ({
  askedAt,
  outcome,
  sql,
  ...target
}: FinishedStatement): RecentAsk | null => {
  const spec = sql.length <= MAX_RAW_SQL ? specOf(outcome, sql) : null;
  return spec
    ? {
        ...target,
        askedAt: askedAt.toISOString(),
        origin: "sql",
        prompt: sqlPrompt(sql),
        spec,
        sql,
      }
    : null;
};
