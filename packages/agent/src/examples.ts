import { questionTokens, scoreWords } from "./schema-filter.ts";
import { singleLine } from "./untrusted-text.ts";

export interface AskExample {
  title: string;
  sql: string;
}

export const MAX_EXAMPLES = 3;
export const MAX_EXAMPLE_SQL = 1200;
const MAX_EXAMPLE_TITLE = 120;
const CLIPPED_MARK = "\n-- (clipped)";

const TITLE_EXACT = 3;
const TITLE_PARTIAL = 1;
const SQL_EXACT = 1;

const clipSql = (sql: string): string => {
  const trimmed = sql.trim();
  return trimmed.length > MAX_EXAMPLE_SQL
    ? `${trimmed.slice(0, MAX_EXAMPLE_SQL).trimEnd()}${CLIPPED_MARK}`
    : trimmed;
};

const exampleScore = (example: AskExample, tokens: readonly string[]) =>
  scoreWords(example.title, tokens, TITLE_EXACT, TITLE_PARTIAL) +
  scoreWords(example.sql, tokens, SQL_EXACT, 0);

export const pickExamples = (
  examples: readonly AskExample[],
  question: string
): AskExample[] => {
  const tokens = questionTokens(question);
  return examples
    .map((example) => ({ example, score: exampleScore(example, tokens) }))
    .filter(({ score }) => score > 0)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, MAX_EXAMPLES)
    .map(({ example }) => ({
      sql: clipSql(example.sql),
      title: singleLine(example.title, MAX_EXAMPLE_TITLE),
    }));
};
