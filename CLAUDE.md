# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Requires Node.js 22.13 or later.

```bash
npm run dev        # Vite dev server
npm run lint
npm run typecheck
npm test           # builds first, then runs every tests/*.test.mjs
```

To run one test file or one test, build once and then call `node --test` directly. Only `tests/rendered-html.test.mjs` needs `dist/`, because it imports the built Worker from `dist/server/index.js`.

```bash
node --test tests/diff-engine.test.mjs
node --test --test-name-pattern="whitespace" tests/diff-engine.test.mjs
```

## Deployment

The Worker is connected to this repository through Cloudflare Workers Builds, so every push to `main` deploys to https://diff.hoshinoshion.com. The dashboard runs:

- build command: `npm test`
- deploy command: `npm run deploy -- --name text-diff-tool --skip-build`

Pushes to other branches build a preview, and Cloudflare comments its URL on the pull request. This needs the empty `previews` block in `wrangler.jsonc`.

A failing test therefore blocks deployment. Keep the `build`, `test` and `deploy` scripts compatible with these commands.

The Worker's settings are in `wrangler.jsonc`. `vinext-cloudflare deploy` refuses to run without that file, and it also checks the source text of `vite.config.ts` for a static `cloudflare` import. Don't add a `cloudflare.config.ts`: it switches the deploy to the `cf` CLI, which rejects `--name`. Check deploy changes with `npm run deploy -- --name text-diff-tool --skip-build --dry-run`.

## Architecture

This is a single-page text diff tool built on vinext, which provides the Next.js App Router API on top of Vite, and deployed to Cloudflare Workers. All diffing happens in the browser.

### Request path and headers

`worker/index.ts` wraps the vinext handler. In production builds only, it adds the security headers. The Content Security Policy allows only the page's own origin plus Cloudflare Web Analytics, which Cloudflare injects into the page. Any new external origin, such as a font or CDN, must be added to that policy or it will be blocked. `'unsafe-inline'` scripts are required because Next.js streams its RSC payload in inline scripts.

### Locale and theme

Both are rendered on the server so the page doesn't flicker on load:

- `lib/request-locale.ts` reads the cookies and `Accept-Language`.
- `app/layout.tsx` sets `<html lang>` and `data-theme` and `data-palette`, then passes the initial values to the client through `app/locale-provider.tsx` and `app/theme-provider.tsx`.
- `app/page.tsx` reads them with `useSyncExternalStore`, using the context value as the server snapshot to avoid hydration mismatches.

The UI strings live in the `translations` object in `app/page.tsx`. The page title and description also appear in `metadataByLocale` in `app/layout.tsx`. Both have `en` and `zh-CN` entries, and both must stay in sync.

`htmlLimitedBots` in `next.config.ts` keeps the title, canonical link and sharing metadata in `<head>`. Without it, vinext streams them into `<body>`.

### Diff pipeline (`lib/diff.ts`)

1. **`buildLineOperations`** compares normalized lines: NFC, plus the whitespace modes `none`, `amount` (like `git diff -b`) and `all` (like `git diff -w`), and optionally lowercased. It trims the common prefix and suffix, then picks a method by size:
   - exact LCS when the table fits under `EXACT_LINE_DIFF_CELL_LIMIT`;
   - otherwise unique-line anchors (patience-style) with recursion between them;
   - otherwise a bounded Myers diff, falling back to all-removed/all-added.
2. **`buildRows`** groups each run of removed and added lines and aligns them into side-by-side `DiffRow`s by line similarity (`alignChangedRows`). The alignment uses a full DP for small runs, then a banded DP, then a greedy pass.
3. **`inlineDiff`** highlights changes within each paired row:
   - Tokens come from `splitTokens`: words, whitespace runs, and single characters for Han, Kana and punctuation.
   - Whitespace and case that the options ignore must never be highlighted.
   - When a single word mostly survives a change, the highlight is refined to individual graphemes with `graphemeDiff`.
4. **`computeDiff`** bundles the rows, inline segments, statistics and character counts. This is what the UI and the worker consume.

The size limits at the top of `lib/diff.ts` keep huge inputs tractable. Don't use `array.push(...items)` on results: spreading more than about 120k items overflows the call stack. Use the `appendAll` helper instead.

`lib/patch.ts` turns the rows into a unified patch. When whitespace or case is ignored, its context lines come from Text A so the patch still applies to Text A.

### Files and saved text

- `lib/text-file.ts` decodes opened and dropped files. It judges the encoding by the content alone, never by the interface language, and returns null for binary files.
- `lib/saved-texts.ts` keeps the texts in `localStorage`, only while the "Keep text" option is on. The entry's existence is what records that the option is on.
- The page opens empty. Each empty text shows the hint, and the example button shows only while both are empty.
- Clearing and opening a file go through `replaceTexts` in `app/page.tsx`, which offers an undo toast.

### Keeping the UI responsive

- **Inline or worker.** `app/use-diff.ts` calls `computeDiff` during render when the input is 20k characters or less, so short texts never wait. Larger inputs go to `lib/diff.worker.ts`:
  - requests are debounced;
  - a worker still busy with an outdated request is terminated;
  - if a Web Worker is unavailable or fails, the diff runs on the main thread instead.

  The worker file uses relative imports only.
- **Drawing.** CodeMirror draws only the lines near the viewport, so long texts stay cheap. The page never renders all rows. The server renders only the empty `StaticEditors`, which the editors replace.

### Editors (`lib/compare-view.ts`)

Editing and comparing happen in the same place: two CodeMirror editors that mark their differences. `app/page.tsx` owns the texts and the options, and `CompareView` shows them. Typing goes out through `onEdit`; everything else comes in through `setTexts`, `setRows`, `setLabels` and `setWrapLines`.

- **Marks.** `setRows` takes the diff and the texts it was made for. It draws nothing until the editors hold those texts, and nothing while an input method is composing, because redrawing would break Chinese input.
- **Alignment.** `lib/align.ts` plans spacers that give each row the same height on both sides. Only rows that both editors have drawn are measured. Don't make the other spacers depend on estimated heights: spacers change the estimates, and the plan then never settles.
- **Scrolling.** The side in use leads and the other follows a shared row, not the same offset, because the undrawn parts can differ in height.
- **Scrollbars.** Where the system's scrollbars take up space, as on Windows, `lib/overlay-scrollbars.ts` hides them and draws floating ones, which show while that side scrolls or the mouse is near the edge. Elsewhere the system's own are kept.
- **Jumping.** The previous and next buttons start from `cursorRow()`, the last cursor position, which outlives the focus moving to the button. `reveal` moves the cursor along, so repeated clicks advance.
- **Tab.** Tab goes from Text A to Text B and Shift+Tab back. CodeMirror gives Tab back to the browser for two seconds after Escape, which keeps the buttons in Text B's heading reachable from the keyboard.
- **Folding.** `lib/diff-view.ts` finds the runs to fold: every matching line, without context, so that the option visibly works on short texts too. It is off until asked for, so that pasted text never seems to vanish. A fold isn't placed over the cursor.
- **CodeMirror version.** Keep `@codemirror/view` on 6.43.x for now. With a spacer after the last line, replacing all text through an input method adds an empty line in 6.44.1 and 6.44.3, and freezes the page in 6.44.4. Before upgrading, select all and insert text without a key press (Playwright's `keyboard.insertText`).
- **Widget size.** CodeMirror doesn't count margins, so space around a block widget must be padding.
- **Small screens.** Below `COMPACT_SCREEN_QUERY` the options move from the bars to a panel. Up to 760px wide the panes stack.

### Syntax highlighting

- `lib/code-language.ts` lists the languages and guesses which one a text is in, from weighted patterns per line. Ordinary text must stay plain, so doubt means `null`. The name of an opened file beats the guess, until its text is replaced as a whole. Each side is judged on its own, and a text too short to tell goes with a similar one on the other side.
- `lib/code-highlight.ts` loads a CodeMirror grammar the first time it is needed. It takes only the grammar, because the packages' own extensions complete words and close tags while typing.
- A new language needs a name, file extensions, patterns, a loader and a snippet in `tests/code-language.test.mjs`.
- The `--code-*` colors are shared by all color themes. They need a contrast of 4.5 on every `--sheet-*-bg` and `--sheet-*-line`. Marked differences drop them for the plain text color.

### Wording and logo

The page compares two equal texts, A and B, not an old and a new version, so UI strings say "difference", never "change". The `removed`/`added` names in the code and tokens stand for sides A and B.

The name is 手边 in Chinese and At Hand in English (`name` in `translations`).

`LogoMark` in `app/page.tsx` and `public/favicon.svg` hold the same drawing. `public/apple-touch-icon.png` and `public/og-image.png` are rendered from it.

### Styling

`app/globals.css` uses plain class names and color tokens:

- Light values are defined on `:root`.
- Dark values appear twice: once inside `@media (prefers-color-scheme: dark)` for `:root:not([data-theme="light"])`, and once for `:root[data-theme="dark"]`. Update both blocks together.
- Component rules must use tokens. A test fails if a hex color appears outside the token blocks.
- `.pane-a` and `.pane-b` set the `--side-*` colors, and everything inside a pane uses those.
- **Color themes.** `lib/palette.ts` lists them, the visitor's choice is in a cookie, and the server renders it as `data-palette`. The default, `mauve`, is in `app/globals.css`, and the others override the same tokens in `app/themes.css`. All sides have the same OKLCH lightness as the default pink, with other hues and as little or less chroma, because green, blue and yellow look more saturated at the same chroma. `PALETTE_BAR_COLORS` repeats each `--bar-bg`.
- Rules for the editors start with `.pane .cm-editor`, which outranks the styles CodeMirror adds.
- Headings and the wordmark use `--font-heading`, a self-hosted subset of Noto Serif SC in `public/fonts/`. It holds printable ASCII and only the Chinese characters that the current headings use. A heading with a new character needs a new subset (`pyftsubset` on the weight 600 instance), or that character falls back to a system font.
- The Tailwind `dark:` variant is redefined in the same file to follow these rules.

Only `sonner` remains from shadcn in `components/ui/`. It is vendored, and some lint rules are relaxed for it. The page's own controls are plain buttons styled in `app/globals.css`.

## Tests

The tests use `node:test`.

- **Loading TypeScript.** Test files load `.ts` modules through Vite's `ssrLoadModule`, because Node 22.13 can't strip types. Each such file needs its own HMR port (24679, 24680, …).
- **Rendered page.** `tests/rendered-html.test.mjs` runs the built Worker in Node, so it replaces the `cloudflare:workers` module with an empty one. Its requests need a browser user agent, because vinext streams the metadata for clients that send none.
- **Source-text tests.** `tests/diff-layout.test.mjs` and `tests/localization.test.mjs` assert on the source text of `app/page.tsx`, `app/layout.tsx`, `app/globals.css` and `lib/compare-view.ts` with regexes. Renaming identifiers or classes they mention breaks them, so update them along with the code.
- **Fuzz tests.** The fuzz tests in `tests/diff-engine.test.mjs` use fixed seeds, so their failures reproduce.
