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
  server: { middlewareMode: true, hmr: { port: 24684 } },
});

after(async () => {
  await vite.close();
});

const { CODE_LANGUAGES, detectLanguage, detectLanguages, languageOfFile } =
  await vite.ssrLoadModule("/lib/code-language.ts");
const { grammarFor, loadHighlighting } = await vite.ssrLoadModule("/lib/code-highlight.ts");

const SNIPPETS = {
  c: '#include <stdio.h>\n\nint main() {\n  printf("hi");\n}',
  csharp: "using System;\nConsole.WriteLine(1);",
  css: ".card {\n  color: red;\n}",
  dart: "import 'package:flutter/material.dart';\nvoid main() => runApp(App());",
  diff: "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b",
  dockerfile: 'FROM node:22\nRUN npm ci\nCMD ["npm", "start"]',
  go: "func main() {\n\tfmt.Println(1)\n}",
  html: "<!doctype html>\n<style>\n.a { color: red; }\n</style>",
  ini: "PORT=3000\nHOST=localhost",
  java: "public class Card {\n  private int size;\n}",
  javascript: "const size = 1;",
  json: '{"name": "x", "sizes": [1, 2]}',
  kotlin: "fun main() {\n  val size = 3\n}",
  less: "@size: 1px;\n.card { width: @size; }",
  lua: "local size = 1\nprint(size)",
  markdown: "# Title\n\n- one\n- two",
  php: "$size = 1;\necho $size;",
  powershell: "Get-ChildItem | Where-Object { $_.Length }",
  python: "def size(x):\n    return x",
  ruby: "def size\n  puts 'x'\nend",
  rust: 'fn main() {\n    println!("hi");\n}',
  scss: "$size: 1px;\n.card { &:hover { width: $size; } }",
  shell: "npm install\nexport PORT=3000",
  sql: "SELECT * FROM users WHERE id = 1;",
  swift: 'func size(of x: Int) -> String {\n  return "1"\n}',
  toml: '[package]\nname = "x"',
  tsx: "export function A({ a }: { a: string }) {\n  return (\n    <div>\n      {a}\n    </div>\n  );\n}",
  typescript: "interface Card {\n  size: number;\n}",
  xml: '<?xml version="1.0"?>\n<a b="1"/>',
  yaml: "services:\n  web:\n    image: nginx\n    ports:\n      - 80",
};

test("recognizes every language on the menu from a short text", () => {
  assert.deepEqual(Object.keys(SNIPPETS).sort(), [...CODE_LANGUAGES].sort());
  for (const [language, snippet] of Object.entries(SNIPPETS)) {
    assert.equal(detectLanguage(snippet), language, snippet);
  }
});

test("leaves ordinary text alone", () => {
  for (const text of [
    "",
    "柠檬磅蛋糕\n\n烤箱预热至 180°C。\n将 200 克黄油和 180 克糖打发至颜色变浅。",
    "Lemon Pound Cake\n\nPreheat the oven to 180°C.\nAdd 3 eggs, one at a time.",
    "会议纪要\n时间：周三\n地点: 三楼\n\n1. 讨论接口（API）的设计；\n- 小李：跟进",
    "姓名: 张三\n电话: 123\n- 备注\n- 其他",
    "Shopping:\n- milk\n- eggs\nTodo:\n- call mom",
    "Hi Bob,\n\nPlease select one item from the list.\nImport the file; then return it to me.",
    "Use git status and git commit to save.\nThen docker run it.\nFrom there, go home.",
    "Alice: hi\nBob: hello",
    "[2024-01-01] server started\n[2024-01-02] error: failed",
    "1,2,3\n4,5,6",
    "[1]",
    "class",
  ]) {
    assert.equal(detectLanguage(text), null, text);
  }
});

test("recognizes JSON on one line, cut off, and without its braces", () => {
  assert.equal(detectLanguage('{\n  "a": 1,\n  "b": {'), "json");
  assert.equal(detectLanguage('"a": 1,\n"b": "x"'), "json");
});

test("tells the language of a file by its name", () => {
  assert.equal(languageOfFile("main.PY"), "python");
  assert.equal(languageOfFile("Dockerfile"), "dockerfile");
  assert.equal(languageOfFile(".env.local"), "ini");
  assert.equal(languageOfFile("notes.txt"), null);
  assert.equal(languageOfFile("notes"), null);
});

test("lets the file name decide, and a short text go with a similar one", () => {
  const none = { left: null, right: null };
  assert.deepEqual(
    detectLanguages({ left: "x", right: "" }, { left: "python", right: null }),
    { left: "python", right: null },
  );
  const python = "def size(x):\n    return x";
  assert.deepEqual(detectLanguages({ left: python, right: "return None" }, none), {
    left: "python",
    right: "python",
  });
  assert.deepEqual(detectLanguages({ left: python, right: "柠檬蛋糕" }, none), {
    left: "python",
    right: null,
  });
});

test("stays fast on long lines", () => {
  const started = performance.now();
  detectLanguage("a ".repeat(500_000));
  detectLanguage(`${"word_".repeat(100)}\n`.repeat(5_000));
  assert.ok(performance.now() - started < 1_000);
});

test("has a grammar for every language", async () => {
  for (const language of CODE_LANGUAGES) assert.ok(await loadHighlighting(language), language);
  assert.equal(grammarFor("php", "$a = 1;"), "php-only");
  assert.equal(grammarFor("php", "<?php $a = 1;"), "php");
});
