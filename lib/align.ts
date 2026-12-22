import type { DiffRow } from "./diff";

export type Side = "left" | "right";

/**
 * Empty space above a line that keeps both sides level. A line number one past
 * the last line stands for the end of the text.
 */
export type Spacer = {
  line: number;
  height: number;
  /** "gap" stands for lines only the other side has. "fill" extends the line
   *  above, whose counterpart wraps onto more lines. */
  kind: "gap" | "fill-same" | "fill-changed";
};

/** Row indexes; the end isn't included. */
export type RowRange = { start: number; end: number };

/** Indexes of the rows whose two lines can differ in height. */
export function findUnevenRows(rows: DiffRow[]) {
  const uneven: number[] = [];
  rows.forEach((row, index) => {
    if (row.kind === "changed" || row.left?.text !== row.right?.text) uneven.push(index);
  });
  return uneven;
}

/**
 * Plans the spacers that give each row the same height on both sides.
 *
 * Only the `drawn` rows have been measured. Outside them the spacers must not
 * depend on the editors' estimated heights: spacers change those estimates, so
 * the plan would never settle. Rows there only get a plain gap for a missing
 * line. The two sides can then be a little apart over a long distance, which
 * scrolling makes up for by following a row instead of an offset.
 */
export function planSpacers(
  rows: DiffRow[],
  unevenRows: number[],
  lineCounts: Record<Side, number>,
  drawn: RowRange,
  measureLine: (side: Side, line: number) => number,
  defaultLineHeight: number,
) {
  const spacers: Record<Side, Spacer[]> = { left: [], right: [] };
  const pending: Record<Side, Spacer[]> = { left: [], right: [] };

  const flush = (side: Side, line: number) => {
    for (const spacer of pending[side]) spacers[side].push({ ...spacer, line });
    pending[side] = [];
  };
  const add = (side: Side, height: number, kind: Spacer["kind"]) => {
    if (height <= 0) return;
    const last = pending[side].at(-1);
    if (last?.kind === kind) last.height += height;
    else pending[side].push({ line: 0, height, kind });
  };
  const flushRow = ({ left, right }: DiffRow) => {
    if (left) flush("left", left.number);
    if (right) flush("right", right.number);
  };

  unevenRows.forEach((index, position) => {
    const row = rows[index];
    const { kind, left, right } = row;
    const isDrawn = index >= drawn.start && index < drawn.end;
    const measure = (side: Side) => {
      const line = row[side];
      if (!line) return 0;
      return isDrawn ? measureLine(side, line.number) : defaultLineHeight;
    };
    const leftHeight = measure("left");
    const rightHeight = measure("right");
    const rowHeight = Math.max(leftHeight, rightHeight);
    const fill = kind === "same" ? "fill-same" : "fill-changed";
    flushRow(row);
    add("left", rowHeight - leftHeight, left ? fill : "gap");
    add("right", rowHeight - rightHeight, right ? fill : "gap");
    // An even row follows, and the spacers belong above it.
    if (unevenRows[position + 1] !== index + 1 && rows[index + 1]) {
      flushRow(rows[index + 1]);
    }
  });

  flush("left", lineCounts.left + 1);
  flush("right", lineCounts.right + 1);
  return spacers;
}
