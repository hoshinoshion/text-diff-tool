import type { DetailedRow, InlinePart, Segment } from "./diff";

export type Side = "left" | "right";

/**
 * One difference to decide on: a stretch within a line, or a run of whole
 * lines that only one text has.
 */
export type Difference = {
  id: number;
  kind: "both" | Side;
  /** Whether it consists of whole lines rather than part of a line. */
  whole: boolean;
  /** Each side's text. Whole lines are joined by line breaks. */
  left: string;
  right: string;
  firstRow: number;
  lastRow: number;
};

/** A stretch of a row. `difference` is null where both texts agree. */
export type MergePart = { difference: number | null; left: string; right: string };

export type MergeDocument = {
  differences: Difference[];
  /** The parts of each changed row, by row index. Unchanged rows have null. */
  rowParts: (MergePart[] | null)[];
};

export type Choices = ReadonlyMap<number, Side>;

const PUNCTUATION_PATTERN = /[\p{P}\p{S}]/u;

const NUMBER_SEPARATOR_PATTERN = /^[.:,/-]$/;

/**
 * Whether two differences are so close together that they read as one: a
 * space or a character apart, or both within a number such as 17:30.
 */
function readsAsOne(before: InlinePart, gap: InlinePart, after: InlinePart) {
  const withinNumber =
    NUMBER_SEPARATOR_PATTERN.test(gap.left) &&
    gap.left === gap.right &&
    [before.left, before.right].every((text) => /\d$/.test(text)) &&
    [after.left, after.right].every((text) => /^\d/.test(text));
  return (
    withinNumber ||
    [gap.left, gap.right].every((text) => {
      const trimmed = text.trim();
      return Array.from(trimmed).length <= 1 && !PUNCTUATION_PATTERN.test(trimmed);
    })
  );
}

function joinCloseParts(parts: InlinePart[]) {
  const joined: InlinePart[] = [];
  parts.forEach((part, index) => {
    const previous = joined.at(-1);
    const joins =
      previous?.changed &&
      (part.changed ||
        (index < parts.length - 1 && readsAsOne(previous, part, parts[index + 1])));
    if (joins) {
      previous.left += part.left;
      previous.right += part.right;
    } else {
      joined.push({ ...part });
    }
  });
  return joined;
}

/** Numbers the differences and splits each changed row around them. */
export function buildMergeDocument(rows: DetailedRow[]): MergeDocument {
  const differences: Difference[] = [];
  const wholeSide = (row: DetailedRow | undefined): Side | null => {
    if (row?.kind !== "changed" || (row.left && row.right)) return null;
    return row.left ? "left" : "right";
  };
  const addDifference = (difference: Omit<Difference, "id">) => {
    const id = differences.length;
    differences.push({ id, ...difference });
    return id;
  };

  const rowParts = rows.map((row, index): MergePart[] | null => {
    if (row.kind === "same") return null;

    const side = wholeSide(row);
    if (side) {
      const left = row.left?.text ?? "";
      const right = row.right?.text ?? "";
      if (wholeSide(rows[index - 1]) === side) {
        differences[differences.length - 1].lastRow = index;
      } else {
        addDifference({
          kind: side,
          whole: true,
          left,
          right,
          firstRow: index,
          lastRow: index,
        });
      }
      return [{ difference: differences.length - 1, left, right }];
    }

    return joinCloseParts(row.segments?.parts ?? []).map(({ changed, left, right }) => ({
      difference: changed
        ? addDifference({
            kind: left && right ? "both" : left ? "left" : "right",
            whole: false,
            left,
            right,
            firstRow: index,
            lastRow: index,
          })
        : null,
      left,
      right,
    }));
  });

  for (const difference of differences) {
    if (difference.kind === "both" || difference.firstRow === difference.lastRow) continue;
    const { kind, firstRow, lastRow } = difference;
    difference[kind] = rows
      .slice(firstRow, lastRow + 1)
      .map((row) => row[kind]?.text ?? "")
      .join("\n");
  }

  return { differences, rowParts };
}

/**
 * The text that results from choosing a side for every difference. Whitespace
 * and case that the options ignore come from Text A, as in the patch, unless
 * Text B was chosen throughout. Choosing one side throughout therefore gives
 * exactly that text.
 */
export function mergeTexts(
  rows: DetailedRow[],
  { differences, rowParts }: MergeDocument,
  choices: Choices,
) {
  const sharedSide: Side = differences.every(({ id }) => choices.get(id) === "right")
    ? "right"
    : "left";
  const lines: string[] = [];

  rows.forEach((row, index) => {
    const parts = rowParts[index];
    if (!parts) {
      lines.push(row[sharedSide]?.text ?? "");
      return;
    }
    const sideOf = (part: MergePart) =>
      part.difference === null ? sharedSide : (choices.get(part.difference) ?? "left");
    // A whole line that only the other text has.
    if ((!row.left || !row.right) && !row[sideOf(parts[0])]) return;
    lines.push(parts.map((part) => part[sideOf(part)]).join(""));
  });

  return lines.join("\n");
}

export type MarkedPart = {
  difference: number | null;
  pieces: { text: string; marked: boolean }[];
};

/**
 * One side of a row's parts, with the exact characters that differ marked. A
 * part can be longer than those, because it covers whole words.
 */
export function markParts(
  parts: MergePart[],
  segments: Segment[] | undefined,
  side: Side,
): MarkedPart[] {
  let index = 0;
  let offset = 0;

  return parts.map((part) => {
    const text = part[side];
    if (!segments) {
      return { difference: part.difference, pieces: text ? [{ text, marked: true }] : [] };
    }

    const pieces: MarkedPart["pieces"] = [];
    let position = 0;
    while (position < text.length && index < segments.length) {
      const segment = segments[index];
      const length = Math.min(text.length - position, segment.text.length - offset);
      pieces.push({
        text: text.slice(position, position + length),
        marked: segment.kind !== "same",
      });
      position += length;
      offset += length;
      if (offset === segment.text.length) {
        index += 1;
        offset = 0;
      }
    }
    return { difference: part.difference, pieces };
  });
}
