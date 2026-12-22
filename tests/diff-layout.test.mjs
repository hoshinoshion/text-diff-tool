import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");

function cssRule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`))?.[1] ?? "";
}

test("keeps no-wrap results in two fixed parallel panes", () => {
  const parallelRule = cssRule(".parallel-diff");
  const paneRule = cssRule(".diff-pane");
  const contentRule = cssRule(".diff-pane-content");

  assert.match(parallelRule, /display:\s*grid/);
  assert.match(
    parallelRule,
    /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/,
  );
  assert.match(paneRule, /overflow-x:\s*auto/);
  assert.match(paneRule, /overflow-y:\s*hidden/);
  assert.match(contentRule, /grid-template-columns:\s*minmax\(100%,\s*max-content\)/);
});

test("wires horizontal scrolling in both directions", () => {
  assert.match(page, /ref=\{side === "left" \? leftDiffPane : rightDiffPane\}/);
  assert.match(
    page,
    /side === "left" \? rightDiffPane\.current : leftDiffPane\.current/,
  );
  assert.match(page, /target\.scrollLeft\s*=\s*source\.scrollLeft/);
});

test("lets wrapped results expand with the page instead of adding vertical scrolling", () => {
  const scrollRule = cssRule(".diff-scroll");
  assert.match(scrollRule, /max-height:\s*none/);
  assert.match(scrollRule, /overflow:\s*visible/);
});

test("applies the same resized height to both editors", () => {
  const inlineHeight = /style=\{editorHeight \? \{ height: `\$\{editorHeight\}px` \} : undefined\}/g;
  // Both editors are rendered from the same markup.
  assert.equal(page.match(inlineHeight)?.length, 1);
  assert.match(page, /editors\.map\(/);
  assert.match(page, /observer\.observe\(left\)/);
  assert.match(page, /observer\.observe\(right\)/);
  assert.match(page, /preferredEditorHeight/);
  assert.match(page, /window\.addEventListener\("resize", handleViewportResize\)/);
});

test("counts the differences and reports clipboard failures", () => {
  assert.match(page, /t\.differenceCount\(differenceStarts\.length\)/);
  assert.match(page, /toast\.error\(t\.copyFailure/);
});

test("wraps the controls cleanly on narrow screens", () => {
  assert.match(cssRule(".toolbar"), /flex-wrap:\s*wrap/);
  assert.match(cssRule(".view-options"), /flex-wrap:\s*wrap/);
});

test("keeps the difference count and navigation in view", () => {
  assert.match(cssRule(".result-heading"), /position:\s*sticky/);
});

test("offers the three whitespace modes as one segmented control", () => {
  assert.match(page, /const WHITESPACE_MODES: readonly WhitespaceMode\[\] = \["none", "amount", "all"\]/);
  assert.match(page, /aria-pressed=\{whitespace === mode\}/);
  assert.match(page, /onClick=\{\(\) => setWhitespace\(mode\)\}/);
});

test("switches to a single unified column on narrow screens", () => {
  assert.match(page, /const NARROW_SCREEN_QUERY = "\(max-width: 760px\)"/);
  assert.match(page, /unified=\{narrowScreen\}/);
  assert.match(cssRule(".unified-line"), /grid-template-columns:\s*28px 28px/);
  assert.match(css, /\.unified-line-removed\s*\{[^}]*var\(--a-wash\)/);
});

test("folds unchanged lines automatically for long results and on request", () => {
  assert.match(page, /foldPreference \?\? rows\.length > AUTO_FOLD_ROW_THRESHOLD/);
  assert.match(page, /buildDisplayItems\(rows, foldUnchanged, expandedFolds\)/);
  assert.match(cssRule(".diff-fold-row"), /grid-column:\s*1 \/ -1/);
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

test("names both texts and tells them apart without color", () => {
  assert.match(page, /<label htmlFor=\{`editor-\$\{side\}`\}>\{label\}<\/label>/);
  assert.match(page, /side === "left" \? t\.textA : t\.textB/);
  assert.match(css, /\.token-removed,\s*\.token-added\s*\{[^}]*text-decoration:\s*underline 2px/);
  assert.match(css, /\.token-removed\s*\{[^}]*text-decoration-style:\s*dashed/);
});
