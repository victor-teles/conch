import type { Extension } from "@codemirror/state";

import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

import { SQL_TOKEN_CLASSES } from "@/lib/sql-highlight";

const theme = EditorView.theme({
  "&": {
    backgroundColor: "transparent",
    color: "var(--foreground)",
    height: "100%",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-completionDetail": {
    color: "var(--panel-muted)",
    fontStyle: "normal",
    marginLeft: "auto",
    paddingLeft: "16px",
  },
  ".cm-completionMatchedText": {
    fontWeight: "600",
    textDecoration: "none",
  },
  ".cm-content": {
    caretColor: "var(--brand)",
    fontFamily: "var(--font-mono)",
    fontSize: "13px",
    lineHeight: "20px",
    padding: "4px 0 12px",
  },
  ".cm-line": { padding: "0 16px" },
  ".cm-line.cm-current-statement": {
    boxShadow: "inset 2px 0 0 var(--panel-border)",
  },
  ".cm-placeholder": { color: "var(--panel-muted)" },
  ".cm-scroller": { fontFamily: "inherit", overflow: "auto" },
  ".cm-tooltip": {
    backgroundColor: "var(--panel-solid)",
    border: "1px solid var(--panel-border)",
    borderRadius: "10px",
    boxShadow: "var(--shadow-panel)",
    overflow: "hidden",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: "var(--font-mono)",
    fontSize: "12px",
    maxHeight: "196px",
    padding: "4px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    alignItems: "center",
    borderRadius: "6px",
    color: "var(--foreground)",
    display: "flex",
    minWidth: "240px",
    padding: "4px 8px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--row-active)",
    color: "var(--foreground)",
  },
});

const highlight = HighlightStyle.define([
  {
    class: SQL_TOKEN_CLASSES.keyword,
    tag: [tags.keyword, tags.bool, tags.null],
  },
  {
    class: SQL_TOKEN_CLASSES.string,
    tag: [tags.string, tags.special(tags.string)],
  },
  { class: SQL_TOKEN_CLASSES.number, tag: tags.number },
  { class: SQL_TOKEN_CLASSES.comment, tag: tags.comment },
  {
    class: SQL_TOKEN_CLASSES.function,
    tag: [tags.typeName, tags.standard(tags.name)],
  },
  {
    class: SQL_TOKEN_CLASSES.punctuation,
    tag: [tags.punctuation, tags.operator],
  },
]);

export const editorTheme: Extension = [theme, syntaxHighlighting(highlight)];
