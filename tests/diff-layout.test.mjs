import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
const content = await readFile(
  new URL("../app/diff-content.tsx", import.meta.url),
  "utf8",
);
const result = await readFile(
  new URL("../app/result-screen.tsx", import.meta.url),
  "utf8",
);

function cssRule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`))?.[1] ?? "";
}

test("keeps lines that don't wrap in two fixed parallel panes", () => {
  assert.match(
    css,
    /\.side-headings,\s*\.parallel-panes\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/,
  );
  assert.match(cssRule(".line-pane"), /overflow-x:\s*auto/);
  assert.match(cssRule(".line-pane"), /overflow-y:\s*hidden/);
  assert.match(
    cssRule(".line-pane-content"),
    /grid-template-columns:\s*minmax\(100%,\s*max-content\)/,
  );
});

test("wires horizontal scrolling in both directions", () => {
  assert.match(content, /ref=\{side === "left" \? leftPane : rightPane\}/);
  assert.match(content, /side === "left" \? rightPane\.current : leftPane\.current/);
  assert.match(content, /target\.scrollLeft\s*=\s*source\.scrollLeft/);
});

test("scrolls the content, not the page, so the controls stay in place", () => {
  assert.match(cssRule(".app"), /height:\s*100dvh/);
  assert.match(cssRule(".app"), /overflow:\s*hidden/);
  assert.match(cssRule(".content"), /overflow:\s*auto/);
});

test("reports clipboard failures", () => {
  assert.match(page, /toast\.error\(t\.copyFailure/);
});

test("offers the three whitespace modes", () => {
  assert.match(page, /const WHITESPACE_MODES: readonly WhitespaceMode\[\] = \["none", "amount", "all"\]/);
  assert.match(page, /checked=\{whitespace === mode\}/);
  assert.match(page, /onChange=\{\(\) => setWhitespace\(mode\)\}/);
});

test("switches to a single unified column on narrow screens", () => {
  assert.match(page, /const NARROW_SCREEN_QUERY = "\(max-width: 760px\)"/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(page, /narrow=\{narrowScreen\}/);
  assert.match(cssRule(".unified-line"), /grid-template-columns:\s*26px 26px/);
});

test("folds unchanged lines automatically for long results and on request", () => {
  assert.match(page, /foldPreference \?\? rows\.length > AUTO_FOLD_ROW_THRESHOLD/);
  assert.match(result, /buildDisplayItems\(rows, foldUnchanged, expandedFolds\)/);
});

test("defines the same dark colors for the system setting and for a manual choice", () => {
  const system = css.match(
    /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]+)\}/,
  )?.[1];
  const manual = css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1];
  const withoutIndent = (block) => block?.replace(/^\s+/gm, "");
  assert.ok(system);
  assert.equal(withoutIndent(system), withoutIndent(manual));
  assert.match(css, /@custom-variant dark/);
  const rules = css.slice(css.indexOf("body {"));
  assert.doesNotMatch(
    rules,
    /#[0-9a-f]{3,6}\b/i,
    "component rules should use color tokens",
  );
});

test("tells Text A and Text B apart without color", () => {
  assert.match(css, /\.mark-left,\s*\.mark-right\s*\{[^}]*text-decoration:\s*underline 2px/);
  assert.match(css, /\.mark-left\s*\{[^}]*text-decoration-style:\s*dashed/);
});
