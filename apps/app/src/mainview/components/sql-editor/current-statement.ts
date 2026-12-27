import type { DecorationSet, EditorView, ViewUpdate } from "@codemirror/view";
import type { DialectType, SqlStatement } from "@conch/core/client";

import { RangeSetBuilder } from "@codemirror/state";
import { Decoration, ViewPlugin } from "@codemirror/view";
import { splitSqlStatements, statementAt } from "@conch/core/client";

export interface EditorSelection {
  text: string;
  from: number;
  to: number;
}

// ⌘↵ runs what is selected, or the statement the cursor is in.
export const statementsToRun = (
  { from, text, to }: EditorSelection,
  dialect: DialectType
): SqlStatement[] => {
  if (from !== to) {
    return splitSqlStatements(text.slice(from, to), dialect);
  }
  const current = statementAt(splitSqlStatements(text, dialect), from);
  return current ? [current] : [];
};

const LINE = Decoration.line({ class: "cm-current-statement" });

const marksFor = (view: EditorView, dialect: DialectType): DecorationSet => {
  const { doc, selection } = view.state;
  const builder = new RangeSetBuilder<Decoration>();
  const statements = splitSqlStatements(doc.toString(), dialect);
  const current = statementAt(statements, selection.main.head);
  if (statements.length > 1 && current && selection.main.empty) {
    const last = doc.lineAt(current.to).number;
    for (let line = doc.lineAt(current.from).number; line <= last; line += 1) {
      const { from } = doc.line(line);
      builder.add(from, from, LINE);
    }
  }
  return builder.finish();
};

// Marks what ⌘↵ would run once there is more than one statement.
export const currentStatement = (dialect: DialectType) =>
  ViewPlugin.define(
    (view) => {
      const marks = {
        decorations: marksFor(view, dialect),
        update(update: ViewUpdate) {
          if (update.docChanged || update.selectionSet) {
            marks.decorations = marksFor(update.view, dialect);
          }
        },
      };
      return marks;
    },
    { decorations: ({ decorations }) => decorations }
  );
