export const SAMPLE_CONNECTION_ID = "sample-store";

// Conch ships an answer for each of these (sample-answers.ts on the bun side),
// so the sample database can be asked something before an AI provider is set.
export const SAMPLE_QUESTIONS = [
  "Revenue by month over the last 12 months",
  "Top 10 customers by total spent",
  "Orders by status",
] as const;

export type SampleQuestion = (typeof SAMPLE_QUESTIONS)[number];

const SPACES = /\s+/g;
const END_MARKS = /[\s?.!]+$/;

const normalized = (text: string): string =>
  text.trim().replaceAll(SPACES, " ").replace(END_MARKS, "").toLowerCase();

export const sampleQuestionOf = (
  connectionId: string,
  prompt: string
): SampleQuestion | null =>
  connectionId === SAMPLE_CONNECTION_ID
    ? (SAMPLE_QUESTIONS.find(
        (question) => normalized(question) === normalized(prompt)
      ) ?? null)
    : null;
