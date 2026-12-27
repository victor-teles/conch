import type {
  ColumnDetail,
  ForeignKeyItem,
  SchemaInfo,
  TableItem,
} from "@conch/core";

export const PREFILTER_THRESHOLD = 150;
export const RELEVANT_TABLES = 40;
const MAX_TABLES_WITH_NEIGHBORS = 80;

const SCORE_TABLE_EXACT = 10;
const SCORE_TABLE_PARTIAL = 5;
const SCORE_COLUMN_EXACT = 3;
const SCORE_COLUMN_PARTIAL = 1;
const SCORE_NOTED_TABLE = 5;
const MIN_TOKEN_LENGTH = 3;

const STOP_WORDS = new Set([
  "all",
  "and",
  "are",
  "by",
  "each",
  "for",
  "from",
  "how",
  "last",
  "many",
  "per",
  "show",
  "the",
  "this",
  "top",
  "what",
  "which",
  "with",
]);

export interface FilteredSchema {
  schema: SchemaInfo;
  omittedTables: number;
}

export interface RelevanceContext {
  notes?: string;
  exampleSql?: readonly string[];
}

export interface RelationLike {
  name: string;
  columns: readonly ColumnDetail[];
  comment?: string | null;
}

interface Relation extends RelationLike {
  key: string;
  schemaName: string;
  table: TableItem | null;
  index: number;
  isCurrent: boolean;
}

const stem = (word: string): string => {
  if (word.endsWith("ies") && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith("ses") || word.endsWith("xes")) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
};

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= MIN_TOKEN_LENGTH)
    .map(stem);

export const questionTokens = (text: string): string[] => [
  ...new Set(words(text).filter((word) => !STOP_WORDS.has(word))),
];

export const scoreWords = (
  text: string,
  tokens: readonly string[],
  exact: number,
  partial: number
): number => {
  const parts = words(text);
  const joined = parts.join("_");
  let score = 0;
  for (const token of tokens) {
    if (parts.includes(token)) {
      score += exact;
    } else if (joined.includes(token)) {
      score += partial;
    }
  }
  return score;
};

const identifiersIn = (texts: readonly string[]): Set<string> =>
  new Set(
    texts
      .join("\n")
      .toLowerCase()
      .split(/[^a-z0-9_$]+/)
      .filter((word) => word.length > 0)
  );

const columnScore = (column: ColumnDetail, tokens: readonly string[]) =>
  scoreWords(column.name, tokens, SCORE_COLUMN_EXACT, SCORE_COLUMN_PARTIAL) +
  scoreWords(
    column.comment ?? "",
    tokens,
    SCORE_COLUMN_EXACT,
    SCORE_COLUMN_PARTIAL
  );

export interface Relevance {
  score(relation: RelationLike): number;
  isExampleTable(name: string): boolean;
}

export const createRelevance = (
  question: string,
  context: RelevanceContext = {}
): Relevance => {
  const tokens = questionTokens(question);
  const noted = identifiersIn([context.notes ?? ""]);
  const exampleTables = identifiersIn(context.exampleSql ?? []);
  return {
    isExampleTable: (name) => exampleTables.has(name.toLowerCase()),
    score: (relation) =>
      scoreWords(
        relation.name,
        tokens,
        SCORE_TABLE_EXACT,
        SCORE_TABLE_PARTIAL
      ) +
      scoreWords(
        relation.comment ?? "",
        tokens,
        SCORE_COLUMN_EXACT,
        SCORE_COLUMN_PARTIAL
      ) +
      (noted.has(relation.name.toLowerCase()) ? SCORE_NOTED_TABLE : 0) +
      relation.columns.reduce(
        (total, column) => total + columnScore(column, tokens),
        0
      ),
  };
};

const relationsOf = (schema: SchemaInfo): Relation[] =>
  schema.schemas
    .flatMap((item, position) => [
      ...item.tables.map((table) => ({
        columns: table.columns,
        comment: table.comment,
        isCurrent: position === 0,
        name: table.name,
        schemaName: item.name,
        table,
      })),
      ...item.views.map((view) => ({
        columns: view.columns,
        comment: view.comment,
        isCurrent: position === 0,
        name: view.name,
        schemaName: item.name,
        table: null,
      })),
    ])
    .map((relation, index) => ({
      ...relation,
      index,
      key: `${relation.schemaName}.${relation.name}`,
    }));

const byRelevance = (relevance: Relevance) => {
  const scores = new Map<Relation, number>();
  const scoreOf = (relation: Relation): number => {
    let score = scores.get(relation);
    if (score === undefined) {
      score = relevance.score(relation);
      scores.set(relation, score);
    }
    return score;
  };
  return (a: Relation, b: Relation): number =>
    scoreOf(b) - scoreOf(a) ||
    Number(b.isCurrent) - Number(a.isCurrent) ||
    (b.table?.rowEstimate ?? 0) - (a.table?.rowEstimate ?? 0) ||
    a.index - b.index;
};

// Drivers name the schema of a referenced table only when it is another one.
const pointsAt = (from: Relation, fk: ForeignKeyItem, to: Relation): boolean =>
  fk.referencedTable === to.key ||
  (from.schemaName === to.schemaName && fk.referencedTable === to.name);

const referencesAny = (from: Relation, to: Relation): boolean =>
  (from.table?.foreignKeys ?? []).some((fk) => pointsAt(from, fk, to));

const neighborKeys = (relation: Relation, all: Relation[]): string[] => {
  const outbound = all
    .filter((other) => referencesAny(relation, other))
    .map((other) => other.key);
  const inbound = all
    .filter((other) => referencesAny(other, relation))
    .map((other) => other.key);
  return [...outbound, ...inbound];
};

const keepRelations = (
  relations: Relation[],
  relevance: Relevance
): Set<string> => {
  const ranked = relations.toSorted(byRelevance(relevance));
  const relevant = ranked.slice(0, RELEVANT_TABLES);
  const kept = new Set(relevant.map((relation) => relation.key));
  for (const relation of relations) {
    if (relevance.isExampleTable(relation.name)) {
      kept.add(relation.key);
    }
  }
  const known = new Set(relations.map((relation) => relation.key));
  for (const relation of relevant) {
    for (const key of neighborKeys(relation, relations)) {
      if (kept.size >= MAX_TABLES_WITH_NEIGHBORS) {
        return kept;
      }
      if (known.has(key)) {
        kept.add(key);
      }
    }
  }
  return kept;
};

export const selectRelevantSchema = (
  schema: SchemaInfo,
  question: string,
  context: RelevanceContext = {}
): FilteredSchema => {
  const relations = relationsOf(schema);
  if (relations.length <= PREFILTER_THRESHOLD) {
    return { omittedTables: 0, schema };
  }
  const kept = keepRelations(relations, createRelevance(question, context));
  const isKept = (schemaName: string, name: string) =>
    kept.has(`${schemaName}.${name}`);
  return {
    omittedTables: relations.length - kept.size,
    schema: {
      schemas: schema.schemas.map((item) => ({
        ...item,
        tables: item.tables.filter((table) => isKept(item.name, table.name)),
        views: item.views.filter((view) => isKept(item.name, view.name)),
      })),
    },
  };
};
