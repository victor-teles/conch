import type { DialectType } from "./types.ts";

import { closingQuote, dollarQuoteEnd, lineEnd } from "./sql-template.ts";

// `from` and `to` are offsets into the text; `to` includes the semicolon,
// which `text` leaves out.
export interface SqlStatement {
  from: number;
  to: number;
  text: string;
}

interface Word {
  text: string;
  at: number;
}

interface Piece {
  from: number;
  to: number;
  end: number;
  words: Word[];
}

const WORD = /[A-Za-z_][\w$]*/y;
const SPACE = /\s/;
const GO_LINE = /^[ \t]*go(?:[ \t]+\d+)?[ \t]*;?[ \t]*$/i;
const ROUTINES = new Set(["event", "function", "proc", "procedure", "trigger"]);
const BLOCK_ENDS = new Set(["if", "loop", "repeat", "while"]);
const NESTED_COMMENTS: ReadonlySet<DialectType> = new Set([
  "duckdb",
  "postgresql",
  "tsql",
]);
const DOLLAR_QUOTES: ReadonlySet<DialectType> = new Set([
  "duckdb",
  "postgresql",
]);
const BACKSLASH_ESCAPES: ReadonlySet<DialectType> = new Set([
  "clickhouse",
  "mysql",
]);

const commentEnd = (sql: string, start: number, nests: boolean): number => {
  let depth = 1;
  let index = start + 2;
  while (index < sql.length) {
    if (sql.startsWith("*/", index)) {
      depth -= 1;
      index += 2;
      if (depth === 0) {
        return index;
      }
    } else if (nests && sql.startsWith("/*", index)) {
      depth += 1;
      index += 2;
    } else {
      index += 1;
    }
  }
  return sql.length;
};

const orEnd = (sql: string, end: number): number =>
  end === -1 ? sql.length : end;

// Postgres reads backslashes only in E'…' strings.
const isEscapeString = (sql: string, quote: number): boolean =>
  /(?:^|[^\w$])e$/i.test(sql.slice(Math.max(0, quote - 2), quote));

const commentAt = (
  sql: string,
  index: number,
  dialect: DialectType
): number | null => {
  if (
    sql.startsWith("--", index) ||
    (sql[index] === "#" && dialect === "mysql")
  ) {
    return lineEnd(sql, index);
  }
  return sql.startsWith("/*", index)
    ? commentEnd(sql, index, NESTED_COMMENTS.has(dialect))
    : null;
};

const quotedAt = (
  sql: string,
  index: number,
  dialect: DialectType
): number | null => {
  const char = sql[index];
  if (char === "'" || char === '"' || char === "`") {
    const escapes =
      (char !== "`" && BACKSLASH_ESCAPES.has(dialect)) ||
      (char === "'" && dialect === "postgresql" && isEscapeString(sql, index));
    return orEnd(sql, closingQuote(sql, index, char, escapes));
  }
  if (char === "[" && dialect === "tsql") {
    return orEnd(sql, closingQuote(sql, index, "]", false));
  }
  if (char === "$" && DOLLAR_QUOTES.has(dialect)) {
    const end = dollarQuoteEnd(sql, index);
    return end === null ? null : orEnd(sql, end);
  }
  return null;
};

const wordAt = (sql: string, index: number): string | null => {
  WORD.lastIndex = index;
  return WORD.exec(sql)?.[0] ?? null;
};

// The body of a trigger or a procedure has semicolons of its own.
const bodyDepth = () => {
  let depth = 0;
  let isRoutine = false;
  let afterEnd = false;
  return {
    depth: () => depth,
    read(word: string, first: string) {
      if (afterEnd && (BLOCK_ENDS.has(word) || word === "case")) {
        depth += word === "case" ? 0 : 1;
        afterEnd = false;
        return;
      }
      afterEnd = word === "end" && depth > 0;
      isRoutine ||=
        ROUTINES.has(word) && (first === "create" || first === "alter");
      if (afterEnd) {
        depth -= 1;
      } else if (isRoutine && word === "begin") {
        depth += 1;
      } else if (depth > 0 && word === "case") {
        depth += 1;
      }
    },
  };
};

const isGoLine = (sql: string, index: number): boolean =>
  (index === 0 || sql[index - 1] === "\n") &&
  GO_LINE.test(sql.slice(index, lineEnd(sql, index)).trimEnd());

const piecesOf = (sql: string, dialect: DialectType): Piece[][] => {
  const batches: Piece[][] = [[]];
  let words: Word[] = [];
  let from = -1;
  let body = bodyDepth();

  const close = (to: number, end: number) => {
    if (words.length > 0 || (from !== -1 && to > from)) {
      batches.at(-1)?.push({ end, from, to, words });
    }
    words = [];
    from = -1;
    body = bodyDepth();
  };

  let index = 0;
  while (index < sql.length) {
    if (dialect === "tsql" && isGoLine(sql, index)) {
      close(index, index);
      batches.push([]);
      index = lineEnd(sql, index) + 1;
      continue;
    }
    if (from === -1 && !SPACE.test(sql[index] ?? "")) {
      from = index;
    }
    const skipped = commentAt(sql, index, dialect);
    if (skipped !== null) {
      index = skipped;
      continue;
    }
    const quoted = quotedAt(sql, index, dialect);
    if (quoted !== null) {
      words.push({ at: index, text: "" });
      index = quoted;
      continue;
    }
    const word = wordAt(sql, index);
    if (word) {
      const text = word.toLowerCase();
      words.push({ at: index, text });
      body.read(text, words[0]?.text ?? "");
      index += word.length;
      continue;
    }
    if (sql[index] === ";" && body.depth() === 0) {
      close(index, index + 1);
    }
    index += 1;
  }
  close(sql.length, sql.length);
  return batches;
};

const CONTROL_BLOCK = new Set(["declare", "begin", "if", "while"]);
const isTransactionWord = (word: Word | undefined): boolean =>
  word?.text === "tran" || word?.text === "transaction";

// SQL Server shares variables across a batch, and a block or a routine runs
// to the end of it, so such a batch stays in one piece.
const isWholeBatch = (pieces: readonly Piece[]): boolean =>
  pieces.some(({ words }) =>
    words.some(({ text }, index) => {
      if (index === 0) {
        return (
          CONTROL_BLOCK.has(text) &&
          !(text === "begin" && isTransactionWord(words[1]))
        );
      }
      return (
        ROUTINES.has(text) &&
        (words[0]?.text === "create" || words[0]?.text === "alter")
      );
    })
  );

const joined = (pieces: readonly Piece[]): Piece[] => {
  const [first] = pieces;
  const last = pieces.at(-1);
  return first && last
    ? [
        {
          ...first,
          end: last.end,
          to: last.to,
          words: pieces.flatMap((p) => p.words),
        },
      ]
    : [];
};

export const splitSqlStatements = (
  sql: string,
  dialect: DialectType
): SqlStatement[] =>
  piecesOf(sql, dialect)
    .flatMap((batch) =>
      dialect === "tsql" && isWholeBatch(batch) ? joined(batch) : batch
    )
    .filter(({ words }) => words.length > 0)
    .map(({ end, from, to }) => ({
      from,
      text: sql.slice(from, to).trim(),
      to: end,
    }));

const QUERY_VERBS = new Set([
  "delete",
  "insert",
  "merge",
  "replace",
  "select",
  "update",
]);
const ROW_CHANGES = new Set(["delete", "insert", "merge", "replace", "update"]);

const depthAt = (sql: string, dialect: DialectType, to: number): number => {
  let depth = 0;
  let index = 0;
  while (index < to) {
    const skipped =
      commentAt(sql, index, dialect) ?? quotedAt(sql, index, dialect);
    if (skipped === null) {
      depth += Number(sql[index] === "(") - Number(sql[index] === ")");
      index += 1;
    } else {
      index = skipped;
    }
  }
  return depth;
};

// Every bare word in it, lower case. Quoted text counts as an empty word.
export const statementWords = (sql: string, dialect: DialectType): string[] =>
  piecesOf(sql, dialect).flatMap((batch) =>
    batch.flatMap(({ words }) => words.map(({ text }) => text))
  );

// What a statement does: its first word, or for WITH the one after the
// common tables.
export const statementVerb = (sql: string, dialect: DialectType): string => {
  const words = piecesOf(sql, dialect)[0]?.[0]?.words ?? [];
  const first = words[0]?.text ?? "";
  if (first !== "with") {
    return first;
  }
  const main = words.find(
    ({ at, text }) => QUERY_VERBS.has(text) && depthAt(sql, dialect, at) === 0
  );
  return main?.text ?? first;
};

export const changesRows = (sql: string, dialect: DialectType): boolean =>
  ROW_CHANGES.has(statementVerb(sql, dialect));

// The statement the cursor is in, or the one before it when it rests on the
// space between two.
export const statementAt = (
  statements: readonly SqlStatement[],
  position: number
): SqlStatement | null =>
  statements.find(({ from, to }) => from <= position && position <= to) ??
  statements.findLast(({ to }) => to < position) ??
  statements[0] ??
  null;
