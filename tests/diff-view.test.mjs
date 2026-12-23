import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

// Load the TypeScript sources through Vite: Node only strips types without a
// flag from 22.18, and the project supports 22.13.
const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: { port: 24680 } },
});

after(async () => {
  await vite.close();
});

const { buildRows } = await vite.ssrLoadModule("/lib/diff.ts");
const { buildDisplayItems, findAdjacentChange, findChangeStarts } = await vite.ssrLoadModule("/lib/diff-view.ts");

const lines = (count, change) =>
  Array.from({ length: count }, (_, index) =>
    index === change ? `changed ${index}` : `line ${index}`,
  ).join("\n");

function describe(items) {
  return items.map((item) =>
    item.type === "row" ? item.index : `fold ${item.start}-${item.end}`,
  );
}

test("folds every unchanged run", () => {
  const rows = buildRows(lines(30, -1), lines(30, 15), "none");
  assert.deepEqual(describe(buildDisplayItems(rows, true)), [
    "fold 0-15",
    15,
    "fold 16-30",
  ]);
});

test("shows every row when folding is off", () => {
  const rows = buildRows(lines(30, -1), lines(30, 15), "none");
  assert.equal(buildDisplayItems(rows, false).length, 30);
});

test("folds single lines, so that short texts react too", () => {
  const rows = buildRows("a\nb\nc", "a\nX\nc", "none");
  assert.deepEqual(describe(buildDisplayItems(rows, true)), ["fold 0-1", 1, "fold 2-3"]);
});

test("finds the first row of each change", () => {
  const rows = buildRows("a\nb\nc\nd\ne", "a\nX\nY\nd\nZ", "none");
  assert.deepEqual(findChangeStarts(rows), [1, 4]);
  assert.deepEqual(findChangeStarts(buildRows("a", "a", "none")), []);
});

test("finds the change before and after the cursor", () => {
  // Changes at rows 1-2, 4 and 6.
  const rows = buildRows("a\nb\nc\nd\ne\nf\ng\nh", "a\nX\nY\nd\nZ\nf\nW\nh", "none");
  const starts = findChangeStarts(rows);
  assert.deepEqual(starts, [1, 4, 6]);
  const next = (row) => findAdjacentChange(rows, starts, row, 1);
  const previous = (row) => findAdjacentChange(rows, starts, row, -1);

  assert.deepEqual([next(null), previous(null)], [0, 2]);
  assert.deepEqual([next(3), previous(3)], [1, 0]);
  // Anywhere inside a change counts as being at it.
  assert.deepEqual([next(2), previous(2)], [1, 2]);
  assert.deepEqual([next(4), previous(4)], [2, 0]);
  // Both directions wrap around.
  assert.deepEqual([next(0), previous(0)], [0, 2]);
  assert.deepEqual([next(7), previous(7)], [0, 2]);
  assert.deepEqual([next(rows.length), previous(rows.length)], [0, 2]);
});
