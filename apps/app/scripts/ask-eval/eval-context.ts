import type { ContextOptions } from "./options.ts";
import type { CaseContext, CaseTarget } from "./run-case.ts";

import { createValueHintCache } from "../../src/bun/value-hints.ts";
import { MESSY_EXAMPLES, withMessyComments } from "./messy-context.ts";
import { MESSY_NOTES } from "./messy-schema.ts";

export type ContextFor = () => CaseContext;

const valueHintsFor = (target: CaseTarget) => {
  const cache = createValueHintCache();
  const source = {
    connectionId: `eval-${target.database}`,
    database: "main",
    dialect: "sqlite" as const,
    run: target.execute,
  };
  return (): CaseContext["loadValueHints"] => (columns, signal) =>
    cache.load(source, columns, signal);
};

export const withEvalContext = (
  target: CaseTarget,
  options: ContextOptions
): { target: CaseTarget; contextFor: ContextFor } => {
  const messy = target.database === "messy";
  const notes = options.notes && messy ? { notes: MESSY_NOTES } : {};
  if (!options.schemaContext) {
    return { contextFor: () => notes, target };
  }
  const shared = valueHintsFor(target);
  const contextFor: ContextFor = () => ({
    ...notes,
    loadValueHints: (options.coldValues ? valueHintsFor(target) : shared)(),
    ...(messy ? { loadExamples: async () => MESSY_EXAMPLES } : {}),
  });
  return {
    contextFor,
    target: messy
      ? { ...target, schema: withMessyComments(target.schema) }
      : target,
  };
};
