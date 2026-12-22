import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import { createServer } from "vite";

const vite = await createServer({
  configFile: false,
  root: fileURLToPath(new URL("..", import.meta.url)),
  appType: "custom",
  logLevel: "silent",
  server: { middlewareMode: true, hmr: { port: 24682 } },
});
after(() => vite.close());

const { computeDiff } = await vite.ssrLoadModule("/lib/diff.ts");
const { buildMergeDocument, markParts, mergeTexts } =
  await vite.ssrLoadModule("/lib/merge.ts");

function compare(left, right, whitespace = "none", ignoreCase = false) {
  const { rows } = computeDiff(left, right, whitespace, ignoreCase);
  const document = buildMergeDocument(rows);
  const merge = (choose) =>
    mergeTexts(
      rows,
      document,
      new Map(document.differences.map((difference) => [difference.id, choose(difference)])),
    );
  return { rows, ...document, merge };
}

const summary = ({ kind, left, right }) => [kind, left, right];

test("lists the differences within a line and those only one text has", () => {
  const { differences } = compare(
    "借期 30 天。\n续借 1 次。\n自习区先到先得。\n完",
    "借期 45 天。\n续借 1 次或 2 次。\n完",
  );
  assert.deepEqual(differences.map(summary), [
    ["both", "30", "45"],
    ["right", "", "或 2 次"],
    ["left", "自习区先到先得。", ""],
  ]);
  assert.deepEqual(differences.map(({ whole }) => whole), [false, false, true]);
});

test("joins differences that are separated by a space or one character", () => {
  assert.deepEqual(compare("a big red box", "a small blue box").differences.map(summary), [
    ["both", "big red", "small blue"],
  ]);
  assert.equal(compare("9:00，闭馆 1 天", "8:00，闭馆 2 天").differences.length, 2);
  assert.deepEqual(compare("至 17:30。", "至 20:00。").differences.map(summary), [
    ["both", "17:30", "20:00"],
  ]);
  assert.equal(compare("a:b", "c:d").differences.length, 2);
});

test("treats a run of whole lines as one difference", () => {
  const { differences } = compare("start\nend", "start\n\none line\nanother\nend");
  assert.equal(differences.length, 1);
  assert.equal(differences[0].kind, "right");
  assert.equal(differences[0].right, "\none line\nanother");
  assert.deepEqual([differences[0].firstRow, differences[0].lastRow], [1, 3]);
});

test("merges the chosen side of each difference", () => {
  const { merge } = compare("一次 5 册\n甲\n每天 1 元", "一次 8 册\n每天 2 元");
  assert.equal(merge(({ id }) => (id === 0 ? "right" : "left")), "一次 8 册\n甲\n每天 1 元");
  assert.equal(merge(({ whole }) => (whole ? "right" : "left")), "一次 5 册\n每天 1 元");
});

test("keeps blank lines and trailing line breaks when merging", () => {
  for (const [left, right] of [
    ["a\n", "a"],
    ["a", "a\n\n"],
    ["", "a\n"],
    ["a\n\nb", "a\nb"],
    ["\n", "x"],
  ]) {
    const { merge } = compare(left, right);
    assert.equal(merge(() => "left"), left);
    assert.equal(merge(() => "right"), right);
  }
});

test("takes ignored whitespace and case from Text A in a mixed merge", () => {
  const { differences, merge } = compare(
    "Hello  World\nfoo( a ) 1\nx 1",
    "hello world\nfoo(a) 2\nx 2",
    "all",
    true,
  );
  assert.equal(differences.length, 2);
  assert.equal(merge(({ id }) => (id === 0 ? "right" : "left")), "Hello  World\nfoo( a ) 2\nx 1");
  assert.equal(merge(() => "right"), "hello world\nfoo(a) 2\nx 2");
});

test("offers whole words but marks only the characters that differ", () => {
  const { rows, rowParts, differences } = compare("two difference here", "two differences here");
  assert.deepEqual(summary(differences[0]), ["both", "difference", "differences"]);
  const marked = markParts(rowParts[0], rows[0].segments.right, "right").find(
    ({ difference }) => difference === 0,
  );
  assert.deepEqual(marked.pieces, [
    { text: "difference", marked: false },
    { text: "s", marked: true },
  ]);
});

function createRandom(seed) {
  let state = seed;
  return (limit) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * limit);
  };
}

test("random texts: one side throughout restores that text, and marks lose nothing", () => {
  const pieces = ["a", "B", "b", " ", "  ", "\t", "\n", "\n\n", "图书", "书", "，", ".", "word", "words", "é", "e\u0301", "👩‍💻"];
  const random = createRandom(20261222);
  const randomText = (length) =>
    Array.from({ length }, () => pieces[random(pieces.length)]).join("");

  for (let round = 0; round < 1_500; round += 1) {
    const left = randomText(random(24));
    const right = random(2)
      ? randomText(random(24))
      : left.replaceAll("b", "word").replace("书", "").replace(" ", "\n");
    const whitespace = ["none", "amount", "all"][random(3)];
    const ignoreCase = random(2) === 1;
    const context = JSON.stringify({ left, right, whitespace, ignoreCase });
    const { rows, rowParts, differences, merge } = compare(left, right, whitespace, ignoreCase);

    if (differences.length) {
      assert.equal(merge(() => "left"), left, context);
      assert.equal(merge(() => "right"), right, context);
    }
    rows.forEach((row, index) => {
      const parts = rowParts[index];
      assert.equal(parts === null, row.kind === "same", context);
      if (!parts) return;
      assert.ok(parts.some(({ difference }) => difference !== null), context);
      for (const side of ["left", "right"]) {
        if (!row[side]) continue;
        const marks = markParts(parts, row.segments?.[side], side);
        const text = marks.flatMap((part) => part.pieces.map((piece) => piece.text)).join("");
        assert.equal(text, row[side].text, context);
        for (const { difference, pieces: marked } of marks) {
          if (difference === null) {
            assert.ok(marked.every((piece) => !piece.marked), context);
          }
        }
      }
    });
  }
});
