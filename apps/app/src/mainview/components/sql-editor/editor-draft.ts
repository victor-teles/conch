// What each connection's editor held, kept for as long as the app runs and
// never written to disk: a draft can hold a password.
const drafts = new Map<string, string>();

export const readDraft = (connectionId: string): string =>
  drafts.get(connectionId) ?? "";

export const writeDraft = (connectionId: string, text: string): void => {
  drafts.set(connectionId, text);
};

export interface OpenedDraft {
  text: string;
  cursor: number;
}

// SQL opened in the editor goes below what was already there, unless it is
// there already.
export const withOpenedSql = (draft: string, sql: string): OpenedDraft => {
  const opened = sql.trim();
  const kept = draft.trimEnd();
  if (!opened) {
    return { cursor: draft.length, text: draft };
  }
  const existing = kept.lastIndexOf(opened);
  if (existing !== -1) {
    return { cursor: existing + opened.length, text: draft };
  }
  if (!kept) {
    return { cursor: opened.length, text: opened };
  }
  const text = `${kept.endsWith(";") ? kept : `${kept};`}\n\n${opened}`;
  return { cursor: text.length, text };
};
