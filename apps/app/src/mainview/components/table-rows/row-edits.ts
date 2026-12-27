import type { RowChange } from "@/lib/ipc";

export type RowValues = Readonly<Record<string, string | null>>;

export interface AddedRow {
  id: number;
  values: RowValues;
}

export interface RowEdits {
  updated: Readonly<Record<number, RowValues>>;
  deleted: readonly number[];
  added: readonly AddedRow[];
}

// Rows are counted the way the grid shows them: the loaded page first, then
// the rows added below it.
export interface EditState {
  loaded: number;
  nextId: number;
  present: RowEdits;
  past: readonly RowEdits[];
}

export type EditEvent =
  | { type: "reset"; loaded: number }
  | {
      type: "set";
      row: number;
      column: string;
      value: string | null;
      original: string | null;
    }
  | { type: "toggle-delete"; row: number }
  | { type: "add" }
  | { type: "undo" };

const NO_EDITS: RowEdits = { added: [], deleted: [], updated: {} };

export const emptyEdits = (loaded: number): EditState => ({
  loaded,
  nextId: 1,
  past: [],
  present: NO_EDITS,
});

const without = (
  updated: RowEdits["updated"],
  row: number
): RowEdits["updated"] =>
  Object.fromEntries(
    Object.entries(updated).filter(([key]) => Number(key) !== row)
  );

// Typing the loaded value back leaves the row untouched.
const setLoaded = (
  edits: RowEdits,
  { row, column, value, original }: Extract<EditEvent, { type: "set" }>
): RowEdits => {
  const others = Object.fromEntries(
    Object.entries(edits.updated[row] ?? {}).filter(([name]) => name !== column)
  );
  const values = value === original ? others : { ...others, [column]: value };
  return {
    ...edits,
    updated:
      Object.keys(values).length > 0
        ? { ...edits.updated, [row]: values }
        : without(edits.updated, row),
  };
};

const setAdded = (
  edits: RowEdits,
  index: number,
  column: string,
  value: string | null
): RowEdits => ({
  ...edits,
  added: edits.added.map((item, at) =>
    at === index
      ? { ...item, values: { ...item.values, [column]: value } }
      : item
  ),
});

const toggleDelete = (
  edits: RowEdits,
  row: number,
  loaded: number
): RowEdits => {
  if (row >= loaded) {
    return {
      ...edits,
      added: edits.added.filter((_item, index) => index !== row - loaded),
    };
  }
  return edits.deleted.includes(row)
    ? { ...edits, deleted: edits.deleted.filter((item) => item !== row) }
    : {
        ...edits,
        deleted: [...edits.deleted, row],
        updated: without(edits.updated, row),
      };
};

const record = (state: EditState, present: RowEdits): EditState => ({
  ...state,
  past: [...state.past, state.present],
  present,
});

export const editReducer = (state: EditState, event: EditEvent): EditState => {
  const { loaded, nextId, past, present } = state;
  switch (event.type) {
    case "reset": {
      return emptyEdits(event.loaded);
    }
    case "set": {
      return record(
        state,
        event.row < loaded
          ? setLoaded(present, event)
          : setAdded(present, event.row - loaded, event.column, event.value)
      );
    }
    case "toggle-delete": {
      return record(state, toggleDelete(present, event.row, loaded));
    }
    case "add": {
      const added = [...present.added, { id: nextId, values: {} }];
      return { ...record(state, { ...present, added }), nextId: nextId + 1 };
    }
    case "undo": {
      const previous = past.at(-1);
      return previous
        ? { ...state, past: past.slice(0, -1), present: previous }
        : state;
    }
    default: {
      throw new Error(`Unknown edit ${event satisfies never}`);
    }
  }
};

export const rowCountOf = ({ loaded, present }: EditState): number =>
  loaded + present.added.length;

export const changesOf = ({ present }: EditState): RowChange[] => [
  ...Object.entries(present.updated).map(
    ([row, values]): RowChange => ({
      kind: "update",
      rowIndex: Number(row),
      values,
    })
  ),
  ...present.deleted.map(
    (rowIndex): RowChange => ({ kind: "delete", rowIndex })
  ),
  ...present.added.map(({ values }): RowChange => ({ kind: "insert", values })),
];

export const changeCount = ({ present }: EditState): number =>
  Object.keys(present.updated).length +
  present.deleted.length +
  present.added.length;

export type RowStatus = "clean" | "edited" | "deleted" | "added";

export const rowStatus = (
  { loaded, present }: EditState,
  row: number
): RowStatus => {
  if (row >= loaded) {
    return "added";
  }
  if (present.deleted.includes(row)) {
    return "deleted";
  }
  return present.updated[row] ? "edited" : "clean";
};

export const editsOfRow = (
  { loaded, present }: EditState,
  row: number
): RowValues | null =>
  (row < loaded ? present.updated[row] : present.added[row - loaded]?.values) ??
  null;
