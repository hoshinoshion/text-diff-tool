import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const editor = await readFile(new URL("../lib/compare-view.ts", import.meta.url), "utf8");
const themes = await readFile(new URL("../app/themes.css", import.meta.url), "utf8");
const palette = await readFile(new URL("../lib/palette.ts", import.meta.url), "utf8");
const page = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");

function cssRule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`))?.[1] ?? "";
}

test("fills the window with two equal panes between fixed bars", () => {
  assert.match(cssRule(".app-shell"), /height:\s*100dvh/);
  assert.match(cssRule(".app-shell"), /grid-template-rows:\s*auto minmax\(0,\s*1fr\) auto/);
  assert.match(
    cssRule(".panes"),
    /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/,
  );
});

test("holds the marks back while an input method is composing", () => {
  assert.match(editor, /!this\.isCurrent\(\) \|\| this\.isComposing\(\)/);
  assert.match(editor, /addEventListener\("compositionend"/);
});

test("counts the differing lines on each side and reports clipboard failures", () => {
  assert.match(page, /t\.linesDiffer\(differingLines\)/);
  assert.doesNotMatch(page, /\{changedRows\} 处变化/);
  assert.match(page, /toast\.error\(t\.copyFailure/);
});

test("offers the three whitespace modes as one segmented control", () => {
  assert.match(page, /const WHITESPACE_MODES: readonly WhitespaceMode\[\] = \["none", "amount", "all"\]/);
  assert.match(page, /aria-pressed=\{whitespace === mode\}/);
  assert.match(page, /onClick=\{\(\) => setWhitespace\(mode\)\}/);
});

test("moves the options to a panel and stacks the panes on small screens", () => {
  const compactQuery = page.match(/COMPACT_SCREEN_QUERY = "([^"]+)"/)?.[1];
  assert.ok(compactQuery);
  assert.ok(css.includes(`@media ${compactQuery}`), "the CSS uses the same width");
  assert.match(css, /@media \(max-width: 760px\)/);
});

test("moves between the two texts with Tab and Shift+Tab", () => {
  assert.match(editor, /key: "Tab", run: \(\) => this\.moveFocus\("right"\)/);
  assert.match(editor, /key: "Shift-Tab", run: \(\) => this\.moveFocus\("left"\)/);
});

test("folds matching lines only on request", () => {
  assert.match(page, /\[foldMatching, setFoldMatching\] = useState\(false\)/);
  assert.match(editor, /buildDisplayItems\(this\.rows, this\.fold\)/);
});

test("defines dark colors for the system setting and for a manual choice", () => {
  assert.match(css, /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)/);
  assert.match(css, /:root\[data-theme="dark"\]\s*\{/);
  assert.match(css, /@custom-variant dark/);
  const rules = css.slice(css.indexOf("body {"));
  assert.doesNotMatch(
    rules,
    /#[0-9a-f]{3,6}\b/i,
    "component rules should use color tokens",
  );
});

test("tells the sides apart by color and names them for screen readers", () => {
  assert.doesNotMatch(page, />\s*\{t\.(before|after)\}\s*</);
  assert.match(page, /names: \{ left: t\.before, right: t\.after \}/);
  assert.match(editor, /"aria-label": this\.labels\.names\[side\]/);
});

test("gives every color theme the same tokens and the matching bar color", () => {
  const bars = [...palette.matchAll(/(\w+): \{ light: "(#\w+)", dark: "(#\w+)" \}/g)];
  assert.equal(bars.length, 5);
  const defaultBar = css.match(/--bar-bg: (#\w+);/)?.[1];
  let tokens;
  for (const [, name, light, dark] of bars) {
    if (name === "mauve") {
      assert.equal(light, defaultBar);
      continue;
    }
    const rule = themes.match(
      new RegExp(`:root:root\\[data-palette="${name}"\\][^{]*\\{([^}]+)\\}`),
    )?.[1];
    assert.ok(rule, name);
    assert.ok(rule.includes(`--bar-bg: light-dark(${light}, ${dark});`), name);
    const names = [...rule.matchAll(/^\s*(--[\w-]+):/gm)].map((match) => match[1]);
    tokens ??= names;
    assert.deepEqual(names, tokens);
  }
});
