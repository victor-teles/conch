import type { DatabaseConnection } from "@conch/core";
import type {
  ActionEffect,
  ActionOutcome,
  ActionTargetSummary,
  BoundValue,
  CompiledAction,
} from "@conch/rpc";

import { DbError } from "@conch/core";
import { isAudited } from "@conch/rpc";

import type { RedactSettings } from "./action-compile.ts";
import type { ActionExecutor, ResolvedCall } from "./action-executor.ts";

import { redactDeep } from "./action-compile.ts";

export interface AuditedRun {
  actionId: string;
  auditWidgetId: string | null;
  label: string;
  effect: ActionEffect;
  summary: ActionTargetSummary;
  bound: BoundValue[];
  compiled: CompiledAction;
  redact: RedactSettings;
}

export interface AuditedRunnerDeps {
  audit: { append(entry: object): Promise<void> };
  executor: Pick<ActionExecutor, "run">;
  newId(): string;
  now(): Date;
}

export const redactionFor = (
  connection: DatabaseConnection | null
): RedactSettings => ({
  customPatterns: connection?.customPiiPatterns,
  enabled: connection?.piiRedaction === true,
});

const withoutResponse = (outcome: ActionOutcome): ActionOutcome => {
  if (!outcome.ok) {
    return outcome;
  }
  const { response: _response, ...rest } = outcome;
  return rest;
};

// The one path a confirmed call takes: the log is written first, and a write
// that can't be logged doesn't run.
export const createAuditedRunner = (deps: AuditedRunnerDeps) => {
  const entryOf = (
    run: AuditedRun,
    executionId: string,
    phase: "started" | "finished",
    outcome: ActionOutcome | null
  ) => ({
    actionId: run.actionId,
    actionLabel: run.label,
    at: deps.now().toISOString(),
    bound: redactDeep(run.bound, run.redact),
    compiled: redactDeep(run.compiled, run.redact),
    durationMs: outcome?.durationMs ?? null,
    effect: run.effect,
    environment: run.summary.environment,
    executionId,
    id: deps.newId(),
    outcome: outcome ? withoutResponse(outcome) : null,
    phase,
    targetKind: run.summary.kind,
    targetName: run.summary.name,
    widgetId: run.auditWidgetId,
  });

  const recordStart = async (run: AuditedRun, executionId: string) => {
    try {
      await deps.audit.append(entryOf(run, executionId, "started", null));
    } catch {
      throw new DbError(
        "AUDIT_FAILED",
        "The activity log couldn't be written, so nothing ran."
      );
    }
  };

  const recordEnd = async (
    run: AuditedRun,
    executionId: string,
    outcome: ActionOutcome
  ) => {
    try {
      await deps.audit.append(entryOf(run, executionId, "finished", outcome));
    } catch (error) {
      console.error(
        `[actions] could not record the end of ${executionId}: ${DbError.fromUnknown(error).code}`
      );
    }
  };

  return async (
    run: AuditedRun,
    call: ResolvedCall
  ): Promise<ActionOutcome> => {
    const executionId = deps.newId();
    const audited = isAudited(run.effect);
    if (audited) {
      await recordStart(run, executionId);
    }
    const outcome = await deps.executor.run(call, new AbortController().signal);
    if (audited) {
      await recordEnd(run, executionId, outcome);
    }
    return outcome;
  };
};

export type AuditedRunner = ReturnType<typeof createAuditedRunner>;
