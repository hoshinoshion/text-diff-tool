import { splitLines, type DiffRow } from "./diff";

const PATCH_CONTEXT_LINES = 3;
const NO_NEWLINE_MARKER = "\\ No newline at end of file";

type PatchLine = { kind: "same" | "removed" | "added"; text: string };

function describeEnd(text: string) {
  const lines = splitLines(text).length;
  const endsWithNewline = /[\r\n]$/.test(text);
  return {
    // splitLines reports an empty last line after a trailing newline. Patches
    // describe that newline by leaving out NO_NEWLINE_MARKER instead.
    lineCount: endsWithNewline ? lines - 1 : lines,
    endsWithNewline,
  };
}

function toPatchLines(leftText: string, rightText: string, rows: DiffRow[]) {
  const leftEnd = describeEnd(leftText);
  const rightEnd = describeEnd(rightText);
  const lines: PatchLine[] = [];
  let removed: PatchLine[] = [];
  let added: PatchLine[] = [];

  const flushChange = () => {
    for (const line of removed) lines.push(line);
    for (const line of added) lines.push(line);
    removed = [];
    added = [];
  };

  for (const row of rows) {
    const left = row.left && row.left.number <= leftEnd.lineCount ? row.left : null;
    const right =
      row.right && row.right.number <= rightEnd.lineCount ? row.right : null;
    const leftUnterminated =
      left?.number === leftEnd.lineCount && !leftEnd.endsWithNewline;
    const rightUnterminated =
      right?.number === rightEnd.lineCount && !rightEnd.endsWithNewline;
    const withMarker = (text: string, unterminated: boolean) =>
      unterminated ? `${text}\n${NO_NEWLINE_MARKER}` : text;

    if (row.kind === "same" && left && right && leftUnterminated === rightUnterminated) {
      flushChange();
      // When whitespace or case is ignored the two sides can differ here.
      // Text A's line keeps the patch applicable to Text A.
      lines.push({ kind: "same", text: withMarker(left.text, leftUnterminated) });
      continue;
    }

    if (left) {
      removed.push({ kind: "removed", text: withMarker(left.text, leftUnterminated) });
    }
    if (right) {
      added.push({ kind: "added", text: withMarker(right.text, rightUnterminated) });
    }
  }
  flushChange();

  return lines;
}

function hunkRange(linesBefore: number, count: number) {
  const start = count ? linesBefore + 1 : linesBefore;
  return count === 1 ? `${start}` : `${start},${count}`;
}

/** Formats a diff as a unified patch that turns Text A into Text B. */
export function buildPatch(leftText: string, rightText: string, rows: DiffRow[]) {
  const lines = toPatchLines(leftText, rightText, rows);
  const output: string[] = [];
  let leftLine = 0;
  let rightLine = 0;
  let index = 0;

  while (index < lines.length) {
    let firstChange = index;
    while (firstChange < lines.length && lines[firstChange].kind === "same") {
      firstChange += 1;
    }
    if (firstChange === lines.length) break;

    const start = Math.max(index, firstChange - PATCH_CONTEXT_LINES);
    leftLine += start - index;
    rightLine += start - index;

    // Extend the hunk until the unchanged run is too long to bridge.
    let lastChange = firstChange;
    for (
      let cursor = firstChange + 1;
      cursor < lines.length && cursor - lastChange <= PATCH_CONTEXT_LINES * 2 + 1;
      cursor += 1
    ) {
      if (lines[cursor].kind !== "same") lastChange = cursor;
    }
    const end = Math.min(lines.length, lastChange + 1 + PATCH_CONTEXT_LINES);

    let leftCount = 0;
    let rightCount = 0;
    const body: string[] = [];
    for (let cursor = start; cursor < end; cursor += 1) {
      const { kind, text } = lines[cursor];
      if (kind !== "added") leftCount += 1;
      if (kind !== "removed") rightCount += 1;
      body.push(`${kind === "same" ? " " : kind === "removed" ? "-" : "+"}${text}`);
    }

    output.push(
      `@@ -${hunkRange(leftLine, leftCount)} +${hunkRange(rightLine, rightCount)} @@`,
    );
    for (const line of body) output.push(line);
    leftLine += leftCount;
    rightLine += rightCount;
    index = end;
  }

  if (!output.length) return "";
  return `--- a/text.txt\n+++ b/text.txt\n${output.join("\n")}\n`;
}
