import type { Language, StreamParser } from "@codemirror/language";
import { indentService, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { styleTags, tagHighlighter, tags as t } from "@lezer/highlight";

import type { CodeLanguage } from "./code-language";

/** Five kinds are enough to read code by. Their colors are in app/globals.css. */
const highlighter = tagHighlighter([
  { tag: [t.keyword, t.modifier, t.operatorKeyword, t.self], class: "code-keyword" },
  {
    tag: [t.string, t.special(t.string), t.regexp, t.character, t.escape, t.inserted],
    class: "code-string",
  },
  { tag: [t.attributeValue, t.link, t.url, t.monospace], class: "code-string" },
  {
    tag: [t.number, t.bool, t.null, t.atom, t.unit, t.color, t.deleted, t.constant(t.name)],
    class: "code-number",
  },
  { tag: [t.comment, t.meta, t.processingInstruction, t.quote], class: "code-comment" },
  {
    tag: [
      t.typeName,
      t.className,
      t.tagName,
      t.attributeName,
      t.labelName,
      t.annotation,
      t.definition(t.propertyName),
      t.function(t.variableName),
      t.function(t.definition(t.variableName)),
      t.function(t.propertyName),
    ],
    class: "code-name",
  },
  { tag: t.heading, class: "code-name code-heading" },
]);

const stream = (parser: StreamParser<unknown>): Language => StreamLanguage.define(parser);

// Only the grammar is used, without the package's own extensions: those also
// complete words and close tags while typing.
const LOADERS: Record<CodeLanguage | "php-only", () => Promise<Language>> = {
  c: async () => (await import("@codemirror/lang-cpp")).cppLanguage,
  csharp: async () => stream((await import("@codemirror/legacy-modes/mode/clike")).csharp),
  css: async () => (await import("@codemirror/lang-css")).cssLanguage,
  dart: async () => stream((await import("@codemirror/legacy-modes/mode/clike")).dart),
  diff: async () => stream((await import("@codemirror/legacy-modes/mode/diff")).diff),
  dockerfile: async () =>
    stream((await import("@codemirror/legacy-modes/mode/dockerfile")).dockerFile),
  go: async () => (await import("@codemirror/lang-go")).goLanguage,
  html: async () => (await import("@codemirror/lang-html")).html().language,
  ini: async () =>
    stream((await import("@codemirror/legacy-modes/mode/properties")).properties),
  java: async () => (await import("@codemirror/lang-java")).javaLanguage,
  javascript: async () => (await import("@codemirror/lang-javascript")).jsxLanguage,
  json: async () =>
    (await import("@codemirror/lang-json")).jsonLanguage.configure({
      props: [styleTags({ PropertyName: t.definition(t.propertyName) })],
    }),
  kotlin: async () => stream((await import("@codemirror/legacy-modes/mode/clike")).kotlin),
  less: async () => stream((await import("@codemirror/legacy-modes/mode/css")).less),
  lua: async () => stream((await import("@codemirror/legacy-modes/mode/lua")).lua),
  markdown: async () => (await import("@codemirror/lang-markdown")).markdownLanguage,
  php: async () => (await import("@codemirror/lang-php")).php().language,
  "php-only": async () => (await import("@codemirror/lang-php")).php({ plain: true }).language,
  powershell: async () =>
    stream((await import("@codemirror/legacy-modes/mode/powershell")).powerShell),
  python: async () => (await import("@codemirror/lang-python")).pythonLanguage,
  ruby: async () => stream((await import("@codemirror/legacy-modes/mode/ruby")).ruby),
  rust: async () => (await import("@codemirror/lang-rust")).rustLanguage,
  scss: async () => stream((await import("@codemirror/legacy-modes/mode/css")).sCSS),
  shell: async () => stream((await import("@codemirror/legacy-modes/mode/shell")).shell),
  sql: async () => (await import("@codemirror/lang-sql")).StandardSQL.language,
  swift: async () => stream((await import("@codemirror/legacy-modes/mode/swift")).swift),
  toml: async () => {
    const { toml } = await import("@codemirror/legacy-modes/mode/toml");
    return stream({ ...toml, tokenTable: { property: t.definition(t.propertyName) } });
  },
  tsx: async () => (await import("@codemirror/lang-javascript")).tsxLanguage,
  typescript: async () => (await import("@codemirror/lang-javascript")).typescriptLanguage,
  xml: async () => (await import("@codemirror/lang-xml")).xmlLanguage,
  yaml: async () => (await import("@codemirror/lang-yaml")).yamlLanguage,
};

export type Grammar = keyof typeof LOADERS;

/** The grammar for a text: PHP without its opening tag needs another one. */
export function grammarFor(language: CodeLanguage | null, text: string): Grammar | null {
  return language === "php" && !/<\?(php\b|=)/.test(text) ? "php-only" : language;
}

const loaded = new Map<Grammar, Promise<Extension>>();

/** Loads a grammar the first time it is needed. */
export function loadHighlighting(grammar: Grammar): Promise<Extension> {
  const existing = loaded.get(grammar);
  if (existing) return existing;
  const loading = LOADERS[grammar]().then((language): Extension => [
    language,
    syntaxHighlighting(highlighter),
    // A guessed language must not change what Enter does.
    indentService.of(() => null),
  ]);
  loaded.set(grammar, loading);
  loading.catch(() => loaded.delete(grammar));
  return loading;
}
