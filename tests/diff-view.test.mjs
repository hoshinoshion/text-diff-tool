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
const { buildDisplayItems, findChangeStarts } = await vite.ssrLoadModule("/lib/diff-view.ts");

const lines = (count, change) =>
  Array.from({ length: count }, (_, index) =>
    index === change ? `changed ${index}` : `line ${index}`,
  ).join("\n");

function describe(items) {
  return items.map((item) =>
    item.type === "row" ? item.index : `fold ${item.start}-${item.end}`,
  );
}

test("folds unchanged runs but keeps context around each change", () => {
  const rows = buildRows(lines(30, -1), lines(30, 15), "none");
  const items = buildDisplayItems(rows, true);

  assert.deepEqual(describe(items), [
    "fold 0-12",
    12, 13, 14, 15, 16, 17, 18,
    "fold 19-30",
  ]);
});

test("shows every row when folding is off", () => {
  const rows = buildRows(lines(30, -1), lines(30, 15), "none");
  assert.equal(buildDisplayItems(rows, false).length, 30);
});

test("does not fold runs that are barely longer than the context", () => {
  const rows = buildRows(lines(10, -1), lines(10, 0).replace("line 9", "x"), "none");
  const items = buildDisplayItems(rows, true);
  assert.equal(items.every((item) => item.type === "row"), true);
});

test("finds the first row of each change", () => {
  const rows = buildRows("a\nb\nc\nd\ne", "a\nX\nY\nd\nZ", "none");
  assert.deepEqual(findChangeStarts(rows), [1, 4]);
  assert.deepEqual(findChangeStarts(buildRows("a", "a", "none")), []);
});
