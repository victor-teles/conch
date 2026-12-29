import type { KeyPress } from "@/lib/key-press";

import { hasPrimary } from "@/lib/key-press";

export interface GridCell {
  row: number;
  column: number;
}

export interface GridSize {
  rows: number;
  columns: number;
}

const PAGE = 10;
const FAR = Number.MAX_SAFE_INTEGER;

const STEPS: Record<string, (far: boolean) => GridCell> = {
  ArrowDown: (far) => ({ column: 0, row: far ? FAR : 1 }),
  ArrowLeft: (far) => ({ column: far ? -FAR : -1, row: 0 }),
  ArrowRight: (far) => ({ column: far ? FAR : 1, row: 0 }),
  ArrowUp: (far) => ({ column: 0, row: far ? -FAR : -1 }),
  End: () => ({ column: FAR, row: 0 }),
  Home: () => ({ column: -FAR, row: 0 }),
  PageDown: () => ({ column: 0, row: PAGE }),
  PageUp: () => ({ column: 0, row: -PAGE }),
};

const clamp = (value: number, count: number): number =>
  Math.max(0, Math.min(count - 1, value));

export const clampCell = (cell: GridCell, size: GridSize): GridCell => ({
  column: clamp(cell.column, size.columns),
  row: clamp(cell.row, size.rows),
});

// Null when the key doesn't move the cursor.
export const moveCell = (
  cell: GridCell,
  press: KeyPress,
  size: GridSize
): GridCell | null => {
  const step = STEPS[press.key]?.(hasPrimary(press));
  return step
    ? clampCell(
        { column: cell.column + step.column, row: cell.row + step.row },
        size
      )
    : null;
};

// The next cell to type in, wrapping onto the next or previous row.
export const nextCell = (
  cell: GridCell,
  delta: 1 | -1,
  size: GridSize
): GridCell => {
  const index = cell.row * size.columns + cell.column + delta;
  if (index < 0 || index >= size.rows * size.columns) {
    return cell;
  }
  return {
    column: index % size.columns,
    row: Math.floor(index / size.columns),
  };
};
