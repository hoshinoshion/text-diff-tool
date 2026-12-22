import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: { port: 24682 } },
});

after(async () => {
  await vite.close();
});

const { buildRows } = await vite.ssrLoadModule("/lib/diff.ts");
const { findUnevenRows, planSpacers } = await vite.ssrLoadModule("/lib/align.ts");

/** A line is 10px tall for every 10 characters it holds. */
const heightOf = (text) => 10 * Math.max(1, Math.ceil(text.length / 10));

function plan(left, right, { whitespace = "none", drawn } = {}) {
  const texts = { left: left.split("\n"), right: right.split("\n") };
  const rows = buildRows(left, right, whitespace);
  const spacers = planSpacers(
    rows,
    findUnevenRows(rows),
    { left: texts.left.length, right: texts.right.length },
    drawn ?? { start: 0, end: rows.length },
    (side, line) => heightOf(texts[side][line - 1]),
    10,
  );
  const top = (side, line) =>
    texts[side].slice(0, line - 1).reduce((sum, text) => sum + heightOf(text), 0) +
    spacers[side]
      .filter((spacer) => spacer.line <= line)
      .reduce((sum, spacer) => sum + spacer.height, 0);
  return { rows, spacers, top, texts };
}

function assertLevel({ rows, top, texts }) {
  for (const { left, right } of rows) {
    if (left && right) assert.equal(top("left", left.number), top("right", right.number));
  }
  assert.equal(top("left", texts.left.length + 1), top("right", texts.right.length + 1));
}

test("adds a gap where only the other side has lines", () => {
  const result = plan("a\nb\nc", "a\nx\ny\nb\nc");
  assert.deepEqual(result.spacers, {
    left: [{ line: 2, height: 20, kind: "gap" }],
    right: [],
  });
  assertLevel(result);
});

test("puts a gap at the end when the other text goes on", () => {
  const result = plan("a\nb", "a\nb\nc");
  assert.deepEqual(result.spacers.left, [{ line: 3, height: 10, kind: "gap" }]);
  assertLevel(result);
});

test("levels lines that wrap differently", () => {
  const result = plan(
    "same\nshort line one\nend",
    "same\nshort line one that wraps much further\nend",
  );
  assert.deepEqual(result.spacers.left, [{ line: 3, height: 20, kind: "fill-changed" }]);
  assertLevel(result);
});

test("levels equal rows whose ignored whitespace wraps differently", () => {
  const result = plan("a b\nend", `a${" ".repeat(20)}b\nend`, { whitespace: "amount" });
  assert.deepEqual(result.spacers.left, [{ line: 2, height: 20, kind: "fill-same" }]);
  assertLevel(result);
});

test("doesn't measure rows outside the drawn ones", () => {
  const { spacers } = plan("a\nb\nc", `a\n${"x".repeat(50)}\nb\nc`, {
    drawn: { start: 2, end: 4 },
  });
  assert.deepEqual(spacers.left, [{ line: 2, height: 10, kind: "gap" }]);
});

test("keeps random texts level", () => {
  let seed = 11;
  const random = (limit) => {
    seed = (seed * 16807) % 2147483647;
    return seed % limit;
  };
  for (let round = 0; round < 200; round += 1) {
    const text = () =>
      Array.from({ length: 1 + random(12) }, () => "abc ".repeat(random(9))).join("\n");
    const left = text();
    const right = text();
    if (left && right) assertLevel(plan(left, right));
  }
});
