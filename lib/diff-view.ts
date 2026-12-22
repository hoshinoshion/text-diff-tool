import type { DiffRow } from "@/lib/diff";

/** Unchanged lines kept visible on each side of a change when folding. */
export const FOLD_CONTEXT_LINES = 3;
const MIN_FOLDED_LINES = 4;

export type DisplayItem =
  | { type: "row"; index: number }
  | { type: "fold"; start: number; end: number };

/**
 * Lists the rows to show, replacing long runs of unchanged rows with fold
 * markers that keep a few lines of context around each change.
 */
export function buildDisplayItems(
  rows: DiffRow[],
  fold: boolean,
  context = FOLD_CONTEXT_LINES,
) {
  const items: DisplayItem[] = [];
  const pushRows = (start: number, end: number) => {
    for (let index = start; index < end; index += 1) {
      items.push({ type: "row", index });
    }
  };
  let index = 0;

  while (index < rows.length) {
    if (!fold || rows[index].kind !== "same") {
      items.push({ type: "row", index });
      index += 1;
      continue;
    }

    let end = index;
    while (end < rows.length && rows[end].kind === "same") end += 1;

    const hiddenStart = index === 0 ? 0 : index + context;
    const hiddenEnd = end === rows.length ? end : end - context;

    if (hiddenEnd - hiddenStart >= MIN_FOLDED_LINES) {
      pushRows(index, hiddenStart);
      items.push({ type: "fold", start: hiddenStart, end: hiddenEnd });
      pushRows(hiddenEnd, end);
    } else {
      pushRows(index, end);
    }

    index = end;
  }

  return items;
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
