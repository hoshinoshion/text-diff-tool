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
  server: { middlewareMode: true, hmr: { port: 24681 } },
});

after(async () => {
  await vite.close();
});

const { buildRows } = await vite.ssrLoadModule("/lib/diff.ts");
const { buildPatch } = await vite.ssrLoadModule("/lib/patch.ts");
const { decodeTextFile } = await vite.ssrLoadModule("/lib/text-file.ts");

const patch = (left, right, ...options) =>
  buildPatch(left, right, buildRows(left, right, ...(options.length ? options : ["none"])));

function createRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return state / 4_294_967_296;
  };
}

/** Applies a patch strictly: every position and context line must match. */
function applyPatch(text, patchText) {
  const source = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const lines = patchText.split("\n").slice(2, -1);
  const output = [];
  let position = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const header = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@$/);
    if (header) {
      const count = Number(header[2] ?? 1);
      const start = count ? Number(header[1]) - 1 : Number(header[1]);
      while (position < start) output.push(source[position++]);
      const newCount = Number(header[4] ?? 1);
      assert.equal(output.length, newCount ? Number(header[3]) - 1 : Number(header[3]));
      continue;
    }
    if (line.startsWith("\\")) continue;
    const content = line.slice(1) + (lines[index + 1]?.startsWith("\\") ? "" : "\n");
    if (line[0] !== "+") assert.equal(source[position++], content);
    if (line[0] !== "-") output.push(content);
  }
  while (position < source.length) output.push(source[position++]);
  return output.join("");
}

test("writes a unified patch with context and hunk ranges", () => {
  const left = "1\n2\n3\n4\n5\n6\n7\n";
  assert.equal(
    patch(left, left.replace("5", "five")),
    "--- a/text.txt\n+++ b/text.txt\n@@ -2,6 +2,6 @@\n 2\n 3\n 4\n-5\n+five\n 6\n 7\n",
  );
  assert.equal(patch(left, left), "");
});

test("records a missing newline at the end of the file", () => {
  assert.equal(
    patch("a\nb\n", "a\nb"),
    "--- a/text.txt\n+++ b/text.txt\n@@ -1,2 +1,2 @@\n a\n-b\n+b\n\\ No newline at end of file\n",
  );
});

test("patches turn one text into the other for random edits", () => {
  const random = createRandom(20_261_222);
  for (let run = 0; run < 600; run += 1) {
    const make = () => {
      const count = Math.floor(random() * 24);
      const text = Array.from({ length: count }, () => "abc "[Math.floor(random() * 4)].trim()).join("\n");
      return random() < 0.5 && text ? `${text}\n` : text;
    };
    const left = make();
    const right =
      random() < 0.3
        ? make()
        : left.split("\n").flatMap((line) =>
            random() < 0.1 ? [] : random() < 0.1 ? [line, "new"] : [line],
          ).join("\n");
    const result = patch(left, right);
    if (left === right) assert.equal(result, "");
    else assert.equal(applyPatch(left, result), right, JSON.stringify({ left, right }));
  }
});

test("patches still apply to Text A when differences are ignored", () => {
  const left = "Title\nfoo  bar\nold\n";
  assert.equal(
    applyPatch(left, patch(left, "TITLE\nfoo bar\nnew\n", "all", true)),
    "Title\nfoo  bar\nnew\n",
  );
});

const bytes = (...values) => new Uint8Array(values);

test("decodes UTF-8, UTF-16 and legacy text files", () => {
  assert.equal(decodeTextFile(new TextEncoder().encode("\ufeffa\r\n中")), "a\n中");
  assert.equal(decodeTextFile(bytes(0xff, 0xfe, 0x2d, 0x4e)), "中");
  assert.equal(decodeTextFile(bytes(0xfe, 0xff, 0x4e, 0x2d)), "中");
  assert.equal(decodeTextFile(bytes()), "");
});

test("tells GBK from Western text by its content", () => {
  const latin1 = (text) => new Uint8Array(Buffer.from(text, "latin1"));
  assert.equal(decodeTextFile(bytes(0xd6, 0xd0, 0xce, 0xc4)), "中文");
  // 朱镕基, whose second character is outside GB 2312.
  assert.equal(decodeTextFile(bytes(0xd6, 0xec, 0xe9, 0x46, 0xbb, 0xf9)), "朱镕基");
  // 國語和漢字, in traditional characters.
  assert.equal(
    decodeTextFile(bytes(0x87, 0xf8, 0xd5, 0x5a, 0xba, 0xcd, 0x9d, 0x68, 0xd7, 0xd6)),
    "國語和漢字",
  );
  // The second and third are also valid GB18030.
  for (const text of ["café", "a naïve idea", "les créées", "Müller, Jürgen\n"]) {
    assert.equal(decodeTextFile(latin1(text)), text);
  }
});

test("decodes UTF-16 without a byte order mark", () => {
  for (const text of ["Hello, world\n", "a", "一\n", "一二三\n第一行，一样\n", "Größe 5 €\n", "ok 😀"]) {
    const littleEndian = Buffer.from(text, "utf16le");
    const bigEndian = Buffer.from(littleEndian).swap16();
    assert.equal(decodeTextFile(new Uint8Array(littleEndian)), text);
    assert.equal(decodeTextFile(new Uint8Array(bigEndian)), text);
  }
});

test("rejects binary files, with or without zero bytes", () => {
  assert.equal(decodeTextFile(bytes(0x89, 0x50, 0x4e, 0x47, 0, 0)), null);
  assert.equal(decodeTextFile(bytes(0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0)), null);
  assert.equal(decodeTextFile(new TextEncoder().encode("%PDF-1.4\n1 0 obj\n")), null);

  const random = createRandom(20_261_225);
  for (let run = 0; run < 200; run += 1) {
    const data = Uint8Array.from({ length: 2_000 }, () => 1 + Math.floor(random() * 255));
    assert.equal(decodeTextFile(data), null);
  }
});
