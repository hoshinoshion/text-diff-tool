import type { DiffRow } from "@/lib/diff";

export type DisplayItem =
  | { type: "row"; index: number }
  | { type: "fold"; start: number; end: number };

/**
 * Lists the rows to show, replacing every run of unchanged rows with a fold
 * marker when folding. Even a single row folds, so that the option always does
 * what it says, also in a short text.
 */
export function buildDisplayItems(rows: DiffRow[], fold: boolean) {
  const items: DisplayItem[] = [];
  let index = 0;

  while (index < rows.length) {
    if (!fold || rows[index].kind !== "same") {
      items.push({ type: "row", index });
      index += 1;
      continue;
    }

    const start = index;
    while (index < rows.length && rows[index].kind === "same") index += 1;
    items.push({ type: "fold", start, end: index });
  }

  return items;
}

/**
 * The change before or after a row, wrapping around at the ends. A row inside a
 * change counts as being at that change. Without a row, it starts from the ends.
 */
export function findAdjacentChange(
  rows: DiffRow[],
  starts: number[],
  row: number | null,
  step: 1 | -1,
) {
  if (row === null) return step === 1 ? 0 : starts.length - 1;
  if (step === 1) {
    const next = starts.findIndex((start) => start > row);
    return next === -1 ? 0 : next;
  }
  const upToRow = starts.findLastIndex((start) => start <= row);
  const previous = rows[row]?.kind === "changed" ? upToRow - 1 : upToRow;
  return previous < 0 ? starts.length - 1 : previous;
}

/** Row index where each run of changed rows starts. */
export function findChangeStarts(rows: DiffRow[]) {
  const starts: number[] = [];
  rows.forEach((row, index) => {
    if (row.kind === "changed" && rows[index - 1]?.kind !== "changed") {
      starts.push(index);
    }
  });
  return starts;
}
