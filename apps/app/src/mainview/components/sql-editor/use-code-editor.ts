import type { DialectType, SchemaInfo } from "@conch/core/client";
import type { RefObject } from "react";

import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  closeCompletion,
  completionKeymap,
} from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder, tooltips } from "@codemirror/view";
import { useCallback, useEffect, useEffectEvent, useRef } from "react";

import type { EditorSelection } from "./current-statement";
import type { OpenedDraft } from "./editor-draft";

import { currentStatement } from "./current-statement";
import { sqlLanguage } from "./editor-language";
import { editorTheme } from "./editor-theme";

const panelSpace = (view: EditorView) =>
  (
    view.dom.closest('[data-slot="sql-editor"]') ?? view.dom
  ).getBoundingClientRect();

interface UseCodeEditorOptions {
  hostRef: RefObject<HTMLDivElement | null>;
  dialect: DialectType;
  schema: SchemaInfo | null;
  initial: OpenedDraft;
  onChange: (text: string) => void;
}

export interface CodeEditor {
  focus: () => void;
  // A completion that is still on its way would take the next Esc.
  dropCompletion: () => void;
  read: () => EditorSelection;
  replace: (text: string) => void;
}

const EMPTY: EditorSelection = { from: 0, text: "", to: 0 };

export const useCodeEditor = ({
  hostRef,
  dialect,
  schema,
  initial,
  onChange,
}: UseCodeEditorOptions): CodeEditor => {
  const viewRef = useRef<EditorView | null>(null);
  const language = useRef(new Compartment());
  const handleChange = useEffectEvent(onChange);
  const languageNow = () => [
    sqlLanguage(dialect, schema),
    currentStatement(dialect),
  ];

  const createView = useEffectEvent(
    (parent: HTMLElement) =>
      new EditorView({
        parent,
        state: EditorState.create({
          doc: initial.text,
          extensions: [
            history(),
            indentOnInput(),
            bracketMatching(),
            closeBrackets(),
            autocompletion({ icons: false }),
            keymap.of([
              { key: "Tab", run: acceptCompletion },
              ...completionKeymap,
              ...closeBracketsKeymap,
              ...historyKeymap,
              ...defaultKeymap,
              indentWithTab,
            ]),
            language.current.of(languageNow()),
            editorTheme,
            EditorView.lineWrapping,
            placeholder("Write SQL. Separate statements with a semicolon."),
            tooltips({ position: "absolute", tooltipSpace: panelSpace }),
            EditorView.contentAttributes.of({ "aria-label": "SQL" }),
            EditorView.updateListener.of((update) => {
              if (update.docChanged) {
                handleChange(update.state.doc.toString());
              }
            }),
          ],
          selection: { anchor: Math.min(initial.cursor, initial.text.length) },
        }),
      })
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }
    const view = createView(host);
    viewRef.current = view;
    view.focus();
    view.dispatch({ scrollIntoView: true });
    return () => {
      viewRef.current = null;
      view.destroy();
    };
  }, [hostRef]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: language.current.reconfigure([
        sqlLanguage(dialect, schema),
        currentStatement(dialect),
      ]),
    });
  }, [dialect, schema]);

  const focus = useCallback(() => viewRef.current?.focus(), []);
  const dropCompletion = useCallback(() => {
    if (viewRef.current) {
      closeCompletion(viewRef.current);
    }
  }, []);
  const read = useCallback((): EditorSelection => {
    const state = viewRef.current?.state;
    if (!state) {
      return EMPTY;
    }
    const { from, to } = state.selection.main;
    return { from, text: state.doc.toString(), to };
  }, []);
  const replace = useCallback((text: string) => {
    const view = viewRef.current;
    view?.dispatch({
      changes: { from: 0, insert: text, to: view.state.doc.length },
      selection: {
        anchor: Math.min(view.state.selection.main.head, text.length),
      },
    });
  }, []);

  return { dropCompletion, focus, read, replace };
};
