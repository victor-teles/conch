import type { TabularResult } from "@conch/core/client";

import { z } from "zod";

export const MAX_EDITOR_SQL = 1_000_000;

const ConnectionId = z.string().min(1).max(200);
const EditorSql = z.string().trim().min(1).max(MAX_EDITOR_SQL);

export const EditorConnectionRequest = z.object({ connectionId: ConnectionId });
export type EditorConnectionRequest = z.infer<typeof EditorConnectionRequest>;

export const EditorStatementRequest = EditorConnectionRequest.extend({
  sql: EditorSql,
});
export type EditorStatementRequest = z.infer<typeof EditorStatementRequest>;

export const RunEditorStatementRequest = EditorStatementRequest.extend({
  // A long script would push everything else out of History.
  remember: z.boolean(),
  runId: z.string().min(1).max(100),
});
export type RunEditorStatementRequest = z.infer<
  typeof RunEditorStatementRequest
>;

export type EditorOutcome =
  | { kind: "rows"; result: TabularResult }
  | { kind: "changed"; affectedRows: number | null; executionTimeMs: number }
  | { kind: "began" }
  | { kind: "ended" }
  // Nothing ran: the statement needs its own confirmation first.
  | { kind: "needs-commit" }
  | { kind: "needs-confirmation" };

export interface EditorTransaction {
  startedAt: string;
  statements: number;
  changedRows: number;
}

export interface EditorTransactionMessage {
  connectionId: string;
  transaction: EditorTransaction | null;
  // Set when the transaction ended without the user asking for it.
  reason: string | null;
}
