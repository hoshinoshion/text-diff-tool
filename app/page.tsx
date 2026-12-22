"use client";

import {
  type DragEvent,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Copy,
  Download,
  FileDiff,
  FolderOpen,
  LoaderCircle,
  Moon,
  RotateCcw,
  Sun,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import { useInitialLocale } from "@/app/locale-provider";
import { useInitialTheme } from "@/app/theme-provider";
import { useDiff } from "@/app/use-diff";
import {
  type DetailedRow,
  type Segment,
  type TextCount,
  type WhitespaceMode,
} from "@/lib/diff";
import {
  AUTO_FOLD_ROW_THRESHOLD,
  buildDisplayItems,
  findChangeStarts,
  type DisplayItem,
} from "@/lib/diff-view";
import {
  isLocale,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  type Locale,
} from "@/lib/locale";
import { buildPatch } from "@/lib/patch";
import {
  forgetSavedTexts,
  readSavedTexts,
  SAVED_TEXTS_KEY,
  saveTexts,
  type Texts,
} from "@/lib/saved-texts";
import { decodeTextFile, MAX_TEXT_FILE_BYTES } from "@/lib/text-file";
import { THEME_COOKIE_KEY, type Theme } from "@/lib/theme";

const LANGUAGE_CHANGE_EVENT = "text-diff-tool-language-change";
const THEME_CHANGE_EVENT = "text-diff-tool-theme-change";
const WHITESPACE_MODES: readonly WhitespaceMode[] = ["none", "amount", "all"];
const NARROW_SCREEN_QUERY = "(max-width: 760px)";
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
// Rendering is the slow part for huge results, so rows appear in batches.
const RENDER_BATCH_SIZE = 1_500;
const SAVE_DEBOUNCE_MS = 300;
const UNDO_TOAST_ID = "undo-replaced-text";
const UNDO_TOAST_MS = 10_000;
const PATCH_FILE_NAME = "changes.patch";
let sessionLocale: Locale | null = null;

const PRESET_TEXTS: Record<Locale, Texts> = {
  en: {
    left: `Lemon Pound Cake

Preheat the oven to 180°C.
Beat 200 g butter with 180 g sugar until pale.
Add 3 eggs, one at a time.
Fold in 200 g flour and the zest of one lemon.
Bake for 45 minutes.`,
    right: `Lemon Pound Cake

Preheat the oven to 175°C.
Beat 200 g soft butter with 160 g sugar until pale and fluffy.
Add 3 eggs, one at a time.
Fold in 200 g flour, a pinch of salt and the zest of two lemons.
Bake for 50 minutes, until a skewer comes out clean.
Let it cool before slicing.`,
  },
  "zh-CN": {
    left: `柠檬磅蛋糕

烤箱预热至 180°C。
将 200 克黄油和 180 克糖打发至颜色变浅。
分三次加入 3 个鸡蛋。
拌入 200 克面粉和一个柠檬的皮屑。
烘烤 45 分钟。`,
    right: `柠檬磅蛋糕

烤箱预热至 175°C。
将 200 克软化黄油和 160 克糖打发至蓬松发白。
分三次加入 3 个鸡蛋。
拌入 200 克面粉、一小撮盐和两个柠檬的皮屑。
烘烤 50 分钟，直到竹签插入后拔出无残留。
放凉后再切片。`,
  },
};

const translations = {
  en: {
    title: "手边 — Compare Two Texts",
    description:
      "Paste two texts and see exactly where they differ, line by line and word by word. Runs entirely in your browser.",
    headline: "Compare text",
    privacy: "Your text never leaves this browser.",
    languageLabel: "Language",
    switchToDark: "Use dark theme",
    switchToLight: "Use light theme",
    workspaceLabel: "Compare texts",
    before: "Text A",
    after: "Text B",
    beforePlaceholder: "Paste text or drop a file…",
    afterPlaceholder: "Paste text or drop a file…",
    clearBefore: "Clear Text A",
    clearAfter: "Clear Text B",
    copyBefore: "Copy Text A",
    copyAfter: "Copy Text B",
    swap: "Swap Text A and Text B",
    startOver: "Start over",
    openBefore: "Open a file as Text A",
    openAfter: "Open a file as Text B",
    cleared: "Text cleared",
    fileOpened: (name: string) => `Opened ${name}`,
    undo: "Undo",
    fileFailure: "Couldn’t open the file",
    fileNotText: (name: string) => `${name} doesn’t look like a text file.`,
    fileTooLarge: (name: string) => `${name} is larger than 5 MB.`,
    ignoreCase: "Ignore case",
    ignoreCaseTitle: "Treat uppercase and lowercase letters as equal",
    keepText: "Keep text",
    keepTextTitle:
      "Save both texts in this browser so they survive a reload. Turning this off deletes the saved copy.",
    keepTextFailure: "Couldn’t save the text",
    keepTextFailureDescription:
      "It is too large, or your browser blocks storage. It won’t be kept after a reload.",
    copyPatch: "Copy as patch",
    downloadPatch: "Download patch",
    changeNavigation: "Jump between differences",
    previousChange: "Previous difference",
    nextChange: "Next difference",
    changeCount: (count: number) =>
      `${count.toLocaleString("en")} ${count === 1 ? "difference" : "differences"}`,
    whitespace: "Whitespace",
    whitespaceExact: "Exact",
    whitespaceExactTitle: "Every space and tab counts",
    whitespaceAmount: "Ignore changes",
    whitespaceAmountTitle:
      "Treat runs of spaces and tabs as one and ignore trailing spaces, like git diff -b",
    whitespaceAll: "Ignore all",
    whitespaceAllTitle: "Leave spaces and tabs out of the comparison, like git diff -w",
    changes: "Differences",
    changeSummaryLabel: "Difference summary",
    changedLineKey: "Lines that differ",
    changedWordsKey: "Words that differ",
    wrapLines: "Wrap lines",
    foldUnchanged: "Hide matching",
    foldUnchangedTitle: "Keep only a few lines around each difference",
    computing: "Comparing…",
    waiting: "Nothing to compare yet",
    waitingDescription: "Paste text into both sides to compare.",
    identical: "No differences",
    identicalDescription: "Both sides match with the current settings.",
    copyFailure: "Couldn’t copy",
    clipboardPermission:
      "Your browser blocked clipboard access. Select the text and copy it by hand.",
    textCount: (lines: number, characters: number) =>
      `${lines.toLocaleString("en")} ${lines === 1 ? "line" : "lines"} · ${characters.toLocaleString("en")} ${
        characters === 1 ? "char" : "chars"
      }`,
    changedLines: (count: number) =>
      `${count.toLocaleString("en")} ${count === 1 ? "line differs" : "lines differ"}`,
    showFolded: (count: number) =>
      `Show ${count.toLocaleString("en")} matching ${count === 1 ? "line" : "lines"}`,
    showMore: (count: number) =>
      `Load more · ${count.toLocaleString("en")} ${count === 1 ? "row" : "rows"} left`,
  },
  "zh-CN": {
    title: "手边 · 文本对比",
    description:
      "粘贴两段文本，逐行、逐词标出差异。全部在浏览器本地完成，内容不会上传。",
    headline: "文本对比",
    privacy: "文本只在你的浏览器里处理，不会上传。",
    languageLabel: "语言",
    switchToDark: "切换到深色",
    switchToLight: "切换到浅色",
    workspaceLabel: "文本对比",
    before: "文本 A",
    after: "文本 B",
    beforePlaceholder: "粘贴文本，或拖入文件…",
    afterPlaceholder: "粘贴文本，或拖入文件…",
    clearBefore: "清空文本 A",
    clearAfter: "清空文本 B",
    copyBefore: "复制文本 A",
    copyAfter: "复制文本 B",
    swap: "对调文本 A 和文本 B",
    startOver: "全部清空",
    openBefore: "打开文件到文本 A",
    openAfter: "打开文件到文本 B",
    cleared: "已清空",
    fileOpened: (name: string) => `已打开 ${name}`,
    undo: "撤销",
    fileFailure: "无法打开文件",
    fileNotText: (name: string) => `${name} 不是文本文件。`,
    fileTooLarge: (name: string) => `${name} 超过 5 MB。`,
    ignoreCase: "忽略大小写",
    ignoreCaseTitle: "大写和小写字母视为相同",
    keepText: "保留文本",
    keepTextTitle:
      "把两侧文本保存在这个浏览器里，刷新后仍在。关闭后会删除已保存的内容。",
    keepTextFailure: "无法保存文本",
    keepTextFailureDescription: "文本太大，或浏览器禁止了存储，刷新后不会保留。",
    copyPatch: "复制为 patch",
    downloadPatch: "下载 patch",
    changeNavigation: "在差异间跳转",
    previousChange: "上一处差异",
    nextChange: "下一处差异",
    changeCount: (count: number) => `共 ${count} 处`,
    whitespace: "空白字符",
    whitespaceExact: "严格比较",
    whitespaceExactTitle: "每个空格和制表符都参与比较",
    whitespaceAmount: "忽略数量",
    whitespaceAmountTitle: "连续空白视为一个，并忽略行尾空白（同 git diff -b）",
    whitespaceAll: "全部忽略",
    whitespaceAllTitle: "完全不比较空格和制表符（同 git diff -w）",
    changes: "差异",
    changeSummaryLabel: "差异统计",
    changedLineKey: "不同的行",
    changedWordsKey: "不同的词",
    wrapLines: "自动换行",
    foldUnchanged: "隐藏相同行",
    foldUnchangedTitle: "只保留每处差异附近的几行",
    computing: "对比中…",
    waiting: "还没有内容",
    waitingDescription: "在上方两侧粘贴文本即可对比。",
    identical: "没有差异",
    identicalDescription: "在当前设置下，两侧内容完全相同。",
    copyFailure: "复制失败",
    clipboardPermission: "浏览器未允许访问剪贴板，请手动选中文本复制。",
    textCount: (lines: number, characters: number) =>
      `${lines} 行 · ${characters} 字`,
    changedLines: (count: number) => `${count} 行不同`,
    showFolded: (count: number) => `展开 ${count} 行相同内容`,
    showMore: (count: number) => `继续加载（剩余 ${count} 行）`,
  },
} satisfies Record<Locale, Record<string, unknown>>;

type Translation = (typeof translations)[Locale];

function getPreferredLocale(): Locale {
  try {
    const savedLocale = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLocale(savedLocale)) return savedLocale;
  } catch {
    // Continue with the language cookie when storage is unavailable.
  }

  const cookieLocale = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${LANGUAGE_COOKIE_KEY}=`))
    ?.split("=", 2)[1];
  if (isLocale(cookieLocale)) return cookieLocale;

  if (sessionLocale) return sessionLocale;
  return navigator.language.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
}

function subscribeToLocale(onStoreChange: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== LANGUAGE_STORAGE_KEY) return;
    sessionLocale = null;
    onStoreChange();
  };

  window.addEventListener("storage", handleStorage);
  window.addEventListener(LANGUAGE_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(LANGUAGE_CHANGE_EVENT, onStoreChange);
  };
}

function getEffectiveTheme(): Theme {
  const chosenTheme = document.documentElement.dataset.theme;
  if (chosenTheme === "light" || chosenTheme === "dark") return chosenTheme;
  return window.matchMedia(DARK_SCHEME_QUERY).matches ? "dark" : "light";
}

function subscribeToTheme(onStoreChange: () => void) {
  const query = window.matchMedia(DARK_SCHEME_QUERY);
  query.addEventListener("change", onStoreChange);
  window.addEventListener(THEME_CHANGE_EVENT, onStoreChange);
  return () => {
    query.removeEventListener("change", onStoreChange);
    window.removeEventListener(THEME_CHANGE_EVENT, onStoreChange);
  };
}

function isNarrowScreen() {
  return window.matchMedia(NARROW_SCREEN_QUERY).matches;
}

function subscribeToScreenWidth(onStoreChange: () => void) {
  const query = window.matchMedia(NARROW_SCREEN_QUERY);
  query.addEventListener("change", onStoreChange);
  return () => query.removeEventListener("change", onStoreChange);
}

// Until React hydrates, the server-rendered controls have no event handlers: a
// click does nothing and React overwrites anything typed into the editors.
// Controls stay disabled until then so they never look ready when they aren't.
function subscribeToNothing() {
  return () => {};
}

function useHydrated() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

/** Two cupped hands holding a ball. Same drawing as public/favicon.svg. */
function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect className="logo-tile" width="64" height="64" rx="16" />
      <path className="logo-left" d="M11 32H30V53A20 20 0 0 1 11 32Z" />
      <path className="logo-right" d="M53 32H34V53A20 20 0 0 0 53 32Z" />
      <circle className="logo-dot" cx="32" cy="19.5" r="8.5" />
    </svg>
  );
}

function TextSegments({ segments }: { segments: Segment[] }) {
  return segments.map((segment, index) => (
    <span key={`${segment.kind}-${index}`} className={`token-${segment.kind}`}>
      {segment.text}
    </span>
  ));
}

function LineText({
  text,
  segments,
}: {
  text: string;
  segments: Segment[] | null | undefined;
}) {
  return (
    <code>{segments ? <TextSegments segments={segments} /> : text || " "}</code>
  );
}

function DiffLineCell({
  row,
  rowIndex,
  side,
}: {
  row: DetailedRow;
  rowIndex: number;
  side: "left" | "right";
}) {
  const line = row[side];

  return (
    <div
      data-row={rowIndex}
      className={`diff-cell diff-cell-${side} diff-cell-${row.kind} ${
        line ? "has-line" : "empty-line"
      }`}
    >
      <span className="line-number">{line?.number ?? ""}</span>
      {line ? (
        <LineText text={line.text} segments={row.segments?.[side]} />
      ) : (
        <code> </code>
      )}
    </div>
  );
}

function FoldButton({
  item,
  label,
  onExpand,
}: {
  item: Extract<DisplayItem, { type: "fold" }>;
  label: string;
  onExpand: (key: string) => void;
}) {
  return (
    <button type="button" className="diff-fold" onClick={() => onExpand(item.key)}>
      <ChevronsUpDown size={14} aria-hidden="true" />
      {label}
    </button>
  );
}

function UnifiedLine({
  rowIndex,
  kind,
  leftNumber,
  rightNumber,
  text,
  segments,
}: {
  rowIndex: number;
  kind: "same" | "removed" | "added";
  leftNumber: number | null;
  rightNumber: number | null;
  text: string;
  segments: Segment[] | null | undefined;
}) {
  return (
    <div data-row={rowIndex} className={`unified-line unified-line-${kind}`}>
      <span className="line-number">{leftNumber ?? ""}</span>
      <span className="line-number">{rightNumber ?? ""}</span>
      <span className="line-marker" aria-hidden="true">
        {kind === "same" ? null : (
          <span className={`side-dot side-dot-${kind === "removed" ? "a" : "b"}`} />
        )}
      </span>
      <LineText text={text} segments={segments} />
    </div>
  );
}

function UnifiedRow({ row, rowIndex }: { row: DetailedRow; rowIndex: number }) {
  if (row.kind === "same") {
    return (
      <UnifiedLine
        rowIndex={rowIndex}
        kind="same"
        leftNumber={row.left?.number ?? null}
        rightNumber={row.right?.number ?? null}
        text={row.right?.text ?? row.left?.text ?? ""}
        segments={null}
      />
    );
  }

  return (
    <>
      {row.left ? (
        <UnifiedLine
          rowIndex={rowIndex}
          kind="removed"
          leftNumber={row.left.number}
          rightNumber={null}
          text={row.left.text}
          segments={row.segments?.left}
        />
      ) : null}
      {row.right ? (
        <UnifiedLine
          rowIndex={rowIndex}
          kind="added"
          leftNumber={null}
          rightNumber={row.right.number}
          text={row.right.text}
          segments={row.segments?.right}
        />
      ) : null}
    </>
  );
}

function itemKey(item: DisplayItem) {
  return item.type === "row" ? `row-${item.index}` : `fold-${item.key}`;
}

const DiffTable = memo(function DiffTable({
  rows,
  items,
  hiddenItemCount,
  wrapLines,
  unified,
  t,
  onExpandFold,
  onShowMore,
}: {
  rows: DetailedRow[];
  items: DisplayItem[];
  hiddenItemCount: number;
  wrapLines: boolean;
  unified: boolean;
  t: Translation;
  onExpandFold: (key: string) => void;
  onShowMore: () => void;
}) {
  const leftDiffPane = useRef<HTMLDivElement>(null);
  const rightDiffPane = useRef<HTMLDivElement>(null);
  const syncingDiffScroll = useRef(false);

  const syncDiffScroll = (
    source: HTMLDivElement,
    target: HTMLDivElement | null,
  ) => {
    if (!target || syncingDiffScroll.current) return;
    syncingDiffScroll.current = true;
    target.scrollLeft = source.scrollLeft;
    window.requestAnimationFrame(() => {
      syncingDiffScroll.current = false;
    });
  };

  const foldButton = (item: Extract<DisplayItem, { type: "fold" }>) => (
    <FoldButton
      item={item}
      label={t.showFolded(item.end - item.start)}
      onExpand={onExpandFold}
    />
  );

  const showMore =
    hiddenItemCount > 0 ? (
      <button type="button" className="diff-show-more" onClick={onShowMore}>
        {t.showMore(hiddenItemCount)}
      </button>
    ) : null;

  const wrapClass = wrapLines ? "wrap-lines" : "no-wrap-lines";

  if (unified) {
    return (
      <div className={`diff-table unified-view ${wrapClass}`}>
        <div className="unified-scroll">
          <div className="unified-content">
            {items.map((item) =>
              item.type === "row" ? (
                <UnifiedRow
                  key={itemKey(item)}
                  row={rows[item.index]}
                  rowIndex={item.index}
                />
              ) : (
                <div className="unified-fold" key={itemKey(item)}>
                  {foldButton(item)}
                </div>
              ),
            )}
          </div>
        </div>
        {showMore}
      </div>
    );
  }

  return (
    <div className={`diff-table ${wrapClass}`}>
      {wrapLines ? (
        <div className="diff-scroll">
          <div className="diff-rows">
            {items.map((item) =>
              item.type === "row" ? (
                <div
                  className={`diff-row diff-row-${rows[item.index].kind}`}
                  key={itemKey(item)}
                >
                  <DiffLineCell row={rows[item.index]} rowIndex={item.index} side="left" />
                  <DiffLineCell row={rows[item.index]} rowIndex={item.index} side="right" />
                </div>
              ) : (
                <div className="diff-fold-row" key={itemKey(item)}>
                  {foldButton(item)}
                </div>
              ),
            )}
          </div>
        </div>
      ) : (
        <div className="parallel-diff">
          {(["left", "right"] as const).map((side) => (
            <div className="diff-pane-group" key={side}>
              <div
                className="diff-pane"
                ref={side === "left" ? leftDiffPane : rightDiffPane}
                onScroll={(event) =>
                  syncDiffScroll(
                    event.currentTarget,
                    side === "left" ? rightDiffPane.current : leftDiffPane.current,
                  )
                }
              >
                <div className="diff-pane-content">
                  {items.map((item) =>
                    item.type === "row" ? (
                      <div
                        className={`diff-pane-row diff-row-${rows[item.index].kind}`}
                        key={itemKey(item)}
                      >
                        <DiffLineCell
                          row={rows[item.index]}
                          rowIndex={item.index}
                          side={side}
                        />
                      </div>
                    ) : (
                      <div className="diff-fold-row" key={itemKey(item)}>
                        {foldButton(item)}
                      </div>
                    ),
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {showMore}
    </div>
  );
});

function CountLabel({ count, t }: { count: TextCount | undefined; t: Translation }) {
  return <span>{count ? t.textCount(count.lines, count.characters) : "…"}</span>;
}

function ToggleButton({
  label,
  title,
  pressed,
  disabled,
  onClick,
}: {
  label: string;
  title?: string;
  pressed: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className="toggle"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
    >
      <span className="toggle-switch" aria-hidden="true" />
      {label}
    </button>
  );
}

function OpenFileButton({
  label,
  disabled,
  onOpen,
}: {
  label: string;
  disabled: boolean;
  onOpen: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        className="icon-button"
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled}
        aria-label={label}
        title={label}
      >
        <FolderOpen size={15} />
      </button>
      <input
        ref={input}
        type="file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Lets the same file be picked again.
          event.target.value = "";
          if (file) onOpen(file);
        }}
      />
    </>
  );
}

function carriesFiles(event: DragEvent<HTMLElement>) {
  return event.dataTransfer.types.includes("Files");
}

/** Scrolls to a result row and briefly outlines it. */
function revealRow(rowIndex: number) {
  const cells = document.querySelectorAll<HTMLElement>(`[data-row="${rowIndex}"]`);
  if (!cells.length) return;
  window.scrollBy({
    top: cells[0].getBoundingClientRect().top - window.innerHeight / 3,
  });
  for (const cell of cells) {
    cell.animate(
      [
        { boxShadow: "inset 0 0 0 2px var(--ring)" },
        { boxShadow: "inset 0 0 0 2px var(--ring)", offset: 0.6 },
        { boxShadow: "inset 0 0 0 2px transparent" },
      ],
      { duration: 1_200 },
    );
  }
}

export default function Home() {
  const initialLocale = useInitialLocale();
  const initialTheme = useInitialTheme();
  const getServerLocale = useCallback(() => initialLocale, [initialLocale]);
  const getServerTheme = useCallback(
    () => initialTheme ?? "light",
    [initialTheme],
  );
  const locale = useSyncExternalStore(
    subscribeToLocale,
    getPreferredLocale,
    getServerLocale,
  );
  const theme = useSyncExternalStore(
    subscribeToTheme,
    getEffectiveTheme,
    getServerTheme,
  );
  const hydrated = useHydrated();
  const narrowScreen = useSyncExternalStore(
    subscribeToScreenWidth,
    isNarrowScreen,
    () => false,
  );
  const [editedTexts, setEditedTexts] = useState<Texts | null>(null);
  const [keepText, setKeepText] = useState(false);
  const [savedTextsChecked, setSavedTextsChecked] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [dropTarget, setDropTarget] = useState<"left" | "right" | null>(null);
  const [visitedChange, setVisitedChange] = useState<{
    rows: DetailedRow[];
    index: number;
  } | null>(null);
  const [whitespace, setWhitespace] = useState<WhitespaceMode>("none");
  const [wrapLines, setWrapLines] = useState(true);
  const [foldPreference, setFoldPreference] = useState<boolean | null>(null);
  const [expandedFolds, setExpandedFolds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [renderLimit, setRenderLimit] = useState(RENDER_BATCH_SIZE);
  const [copied, setCopied] = useState<"left" | "right" | "patch" | null>(null);
  const copiedTimer = useRef<number | undefined>(undefined);
  const [editorHeight, setEditorHeight] = useState<number | null>(null);
  const preferredEditorHeight = useRef<number | null>(null);
  const resizingViewport = useRef(false);
  const leftEditor = useRef<HTMLTextAreaElement>(null);
  const rightEditor = useRef<HTMLTextAreaElement>(null);
  const syncedEditor = useRef<HTMLTextAreaElement | null>(null);
  const t = translations[locale];
  const { left: leftText, right: rightText } = editedTexts ?? PRESET_TEXTS[locale];

  // Saved text can only be read in the browser, so it replaces the example
  // right after hydration.
  if (hydrated && !savedTextsChecked) {
    setSavedTextsChecked(true);
    const saved = readSavedTexts();
    if (saved) {
      setKeepText(true);
      setEditedTexts(saved.texts);
    }
  }

  const setLeftText = (text: string) => {
    toast.dismiss(UNDO_TOAST_ID);
    setEditedTexts((currentTexts) => ({
      left: text,
      right: (currentTexts ?? PRESET_TEXTS[locale]).right,
    }));
  };

  const setRightText = (text: string) => {
    toast.dismiss(UNDO_TOAST_ID);
    setEditedTexts((currentTexts) => ({
      left: (currentTexts ?? PRESET_TEXTS[locale]).left,
      right: text,
    }));
  };

  const { result, pending } = useDiff(
    leftText,
    rightText,
    whitespace,
    ignoreCase,
  );
  const rows = useMemo(() => result?.rows ?? [], [result]);
  const foldUnchanged = foldPreference ?? rows.length > AUTO_FOLD_ROW_THRESHOLD;
  const displayItems = useMemo(
    () => buildDisplayItems(rows, foldUnchanged, expandedFolds),
    [rows, foldUnchanged, expandedFolds],
  );
  const visibleItems = useMemo(
    () => displayItems.slice(0, renderLimit),
    [displayItems, renderLimit],
  );
  const changedRows = result?.changedRows ?? 0;
  const changeStarts = useMemo(() => findChangeStarts(rows), [rows]);
  // A new result starts again from its first change.
  const currentChange = visitedChange?.rows === rows ? visitedChange.index : null;

  const expandFold = useCallback((key: string) => {
    setExpandedFolds((current) => new Set(current).add(key));
  }, []);

  const showMoreRows = useCallback(() => {
    setRenderLimit((current) => current + RENDER_BATCH_SIZE);
  }, []);

  useEffect(() => {
    if (visitedChange) revealRow(findChangeStarts(visitedChange.rows)[visitedChange.index]);
  }, [visitedChange]);

  useEffect(() => {
    if (!keepText) return;

    const save = () => {
      if (saveTexts(editedTexts)) return;
      forgetSavedTexts();
      setKeepText(false);
      toast.error(t.keepTextFailure, {
        description: t.keepTextFailureDescription,
      });
    };
    // Turning the option off in another tab must not be undone by this one.
    const handleStorage = (event: StorageEvent) => {
      const removed = event.key === SAVED_TEXTS_KEY && event.newValue === null;
      if (removed || event.key === null) setKeepText(false);
    };

    const timer = window.setTimeout(save, SAVE_DEBOUNCE_MS);
    window.addEventListener("pagehide", save);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("storage", handleStorage);
    };
  }, [keepText, editedTexts, t.keepTextFailure, t.keepTextFailureDescription]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t.title;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", t.description);
    document.cookie = `${LANGUAGE_COOKIE_KEY}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [locale, t.description, t.title]);

  useEffect(() => {
    const left = leftEditor.current;
    const right = rightEditor.current;
    if (!left || !right) return;

    const clampHeight = (height: number) => {
      const computedStyle = window.getComputedStyle(left);
      const minimumHeight = Number.parseFloat(computedStyle.minHeight) || 170;
      const parsedMaximum = Number.parseFloat(computedStyle.maxHeight);
      const maximumHeight = Number.isFinite(parsedMaximum)
        ? parsedMaximum
        : window.innerHeight * 0.8;
      return Math.min(maximumHeight, Math.max(minimumHeight, Math.round(height)));
    };

    const observer = new ResizeObserver((entries) => {
      if (resizingViewport.current) return;

      const leftHeight = left.getBoundingClientRect().height;
      const rightHeight = right.getBoundingClientRect().height;
      if (Math.abs(leftHeight - rightHeight) <= 1) return;

      const resizedEntry = entries.find(
        (entry) => entry.target === left || entry.target === right,
      );
      if (!resizedEntry) return;

      const requestedHeight = resizedEntry.target.getBoundingClientRect().height;
      preferredEditorHeight.current = requestedHeight;
      setEditorHeight(clampHeight(requestedHeight));
    });

    let firstFrame = 0;
    let secondFrame = 0;
    const handleViewportResize = () => {
      resizingViewport.current = true;
      const preferredHeight = preferredEditorHeight.current;
      setEditorHeight(
        preferredHeight === null ? null : clampHeight(preferredHeight),
      );

      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      firstFrame = window.requestAnimationFrame(() => {
        secondFrame = window.requestAnimationFrame(() => {
          resizingViewport.current = false;
        });
      });
    };

    observer.observe(left);
    observer.observe(right);
    window.addEventListener("resize", handleViewportResize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", handleViewportResize);
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, []);

  const selectLanguage = (nextLocale: Locale) => {
    sessionLocale = nextLocale;
    document.cookie = `${LANGUAGE_COOKIE_KEY}=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLocale);
    } catch {
      // The selection still applies for this session when storage is unavailable.
    }
    window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
  };

  const toggleTheme = () => {
    const nextTheme: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    document.cookie = `${THEME_COOKIE_KEY}=${nextTheme}; Path=/; Max-Age=31536000; SameSite=Lax`;
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  const toggleKeepText = () => {
    if (keepText) forgetSavedTexts();
    setKeepText(!keepText);
  };

  /** Replaces text in a way the browser's own undo can't restore. */
  const replaceTexts = (texts: Partial<Texts>, message: string) => {
    const previousTexts = editedTexts;
    setEditedTexts((currentTexts) => ({
      ...(currentTexts ?? PRESET_TEXTS[locale]),
      ...texts,
    }));
    toast(message, {
      id: UNDO_TOAST_ID,
      duration: UNDO_TOAST_MS,
      action: { label: t.undo, onClick: () => setEditedTexts(previousTexts) },
    });
  };

  const readFile = async (file: File) => {
    if (file.size > MAX_TEXT_FILE_BYTES) {
      toast.error(t.fileFailure, { description: t.fileTooLarge(file.name) });
      return null;
    }
    try {
      const text = decodeTextFile(new Uint8Array(await file.arrayBuffer()), locale);
      if (text !== null) return text;
      toast.error(t.fileFailure, { description: t.fileNotText(file.name) });
    } catch {
      toast.error(t.fileFailure);
    }
    return null;
  };

  const openFile = async (side: "left" | "right", file: File) => {
    const text = await readFile(file);
    if (text !== null) replaceTexts({ [side]: text }, t.fileOpened(file.name));
  };

  const openTwoFiles = async (leftFile: File, rightFile: File) => {
    const left = await readFile(leftFile);
    const right = await readFile(rightFile);
    if (left === null || right === null) return;
    replaceTexts(
      { left, right },
      t.fileOpened(`${leftFile.name}, ${rightFile.name}`),
    );
  };

  const sheetDropHandlers = (side: "left" | "right") => ({
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!hydrated || !carriesFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = "copy";
      setDropTarget(side);
    },
    onDragLeave: (event: DragEvent<HTMLElement>) => {
      const next = event.relatedTarget;
      if (next instanceof Node && event.currentTarget.contains(next)) return;
      setDropTarget(null);
    },
    onDrop: (event: DragEvent<HTMLElement>) => {
      setDropTarget(null);
      if (!hydrated || !carriesFiles(event)) return;
      event.preventDefault();
      const [first, second] = event.dataTransfer.files;
      if (first && second) void openTwoFiles(first, second);
      else if (first) void openFile(side, first);
    },
  });

  const visitChange = (step: 1 | -1) => {
    const count = changeStarts.length;
    if (!count) return;
    const index =
      currentChange === null
        ? step === 1
          ? 0
          : count - 1
        : (currentChange + step + count) % count;
    const position = displayItems.findIndex(
      (item) => item.type === "row" && item.index === changeStarts[index],
    );
    setRenderLimit((current) =>
      Math.max(
        current,
        Math.ceil((position + 1) / RENDER_BATCH_SIZE) * RENDER_BATCH_SIZE,
      ),
    );
    setVisitedChange({ rows, index });
  };

  const downloadPatch = () => {
    const url = URL.createObjectURL(
      new Blob([buildPatch(leftText, rightText, rows)], { type: "text/x-diff" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = PATCH_FILE_NAME;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  const swapTexts = () => {
    toast.dismiss(UNDO_TOAST_ID);
    setEditedTexts({ left: rightText, right: leftText });
  };

  const clearTexts = () => {
    if (leftText || rightText) replaceTexts({ left: "", right: "" }, t.cleared);
  };

  const copyText = async (source: "left" | "right" | "patch") => {
    const text =
      source === "patch"
        ? buildPatch(leftText, rightText, rows)
        : source === "left"
          ? leftText
          : rightText;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(source);
      window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(null), 1200);
    } catch {
      toast.error(t.copyFailure, {
        description: t.clipboardPermission,
      });
    }
  };

  const syncEditorScroll = (
    source: HTMLTextAreaElement,
    target: HTMLTextAreaElement | null,
  ) => {
    // This scroll came from the other editor. Syncing it back would move that
    // editor to a rounded position while the person is still scrolling it.
    if (syncedEditor.current === source) {
      syncedEditor.current = null;
      return;
    }
    if (!target || source.scrollHeight <= source.clientHeight) return;
    const progress = source.scrollTop / (source.scrollHeight - source.clientHeight);
    const previousScrollTop = target.scrollTop;
    target.scrollTop = progress * (target.scrollHeight - target.clientHeight);
    // Without movement no scroll event follows.
    if (target.scrollTop !== previousScrollTop) syncedEditor.current = target;
  };

  const whitespaceOptions: Record<WhitespaceMode, { label: string; title: string }> = {
    none: { label: t.whitespaceExact, title: t.whitespaceExactTitle },
    amount: { label: t.whitespaceAmount, title: t.whitespaceAmountTitle },
    all: { label: t.whitespaceAll, title: t.whitespaceAllTitle },
  };

  let diffContent;
  if (!result) {
    diffContent = (
      <div className="empty-state">
        <LoaderCircle size={20} className="animate-spin" aria-hidden="true" />
        <strong>{t.computing}</strong>
      </div>
    );
  } else if (rows.length === 0) {
    diffContent = (
      <div className="empty-state">
        <strong>{t.waiting}</strong>
        <p>{t.waitingDescription}</p>
      </div>
    );
  } else if (changedRows === 0) {
    diffContent = (
      <div className="empty-state success-state">
        <span className="empty-icon" aria-hidden="true">
          <Check size={18} strokeWidth={2.5} />
        </span>
        <strong>{t.identical}</strong>
        <p>{t.identicalDescription}</p>
      </div>
    );
  } else {
    diffContent = (
      <DiffTable
        rows={rows}
        items={visibleItems}
        hiddenItemCount={displayItems.length - visibleItems.length}
        wrapLines={wrapLines}
        unified={narrowScreen}
        t={t}
        onExpandFold={expandFold}
        onShowMore={showMoreRows}
      />
    );
  }

  return (
    <main
      className="app-shell"
      data-hydrated={hydrated ? "true" : "false"}
      // A file dropped beside the editors would replace the page.
      onDragOver={(event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "none";
      }}
      onDrop={(event) => {
        if (carriesFiles(event)) event.preventDefault();
      }}
    >
      <div className="stage">
        <header className="masthead">
          <div className="wordmark" lang="zh-CN">
            <LogoMark />
            手边
          </div>
          <div className="masthead-actions">
            <div className="language-switch" role="group" aria-label={t.languageLabel}>
              <button
                type="button"
                disabled={!hydrated}
                aria-pressed={locale === "en"}
                onClick={() => selectLanguage("en")}
                lang="en"
              >
                EN
              </button>
              <button
                type="button"
                disabled={!hydrated}
                aria-pressed={locale === "zh-CN"}
                onClick={() => selectLanguage("zh-CN")}
                lang="zh-CN"
              >
                中文
              </button>
            </div>
            <button
              type="button"
              disabled={!hydrated}
              className="icon-button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? t.switchToLight : t.switchToDark}
              title={theme === "dark" ? t.switchToLight : t.switchToDark}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <div className="intro">
          <h1>{t.headline}</h1>
        </div>

        <section className="compare" aria-label={t.workspaceLabel}>
          <div className="sheets">
            <article
              className={`sheet sheet-before ${dropTarget === "left" ? "is-drop-target" : ""}`}
              {...sheetDropHandlers("left")}
            >
              <div className="sheet-heading">
                <span className="side-dot side-dot-a" aria-hidden="true" />
                <span className="sheet-count">
                  <CountLabel count={result?.leftCount} t={t} />
                </span>
                <span className="sheet-actions">
                  <OpenFileButton
                    label={t.openBefore}
                    disabled={!hydrated}
                    onOpen={(file) => void openFile("left", file)}
                  />
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => copyText("left")}
                    disabled={!hydrated || !leftText}
                    aria-label={t.copyBefore}
                    title={t.copyBefore}
                  >
                    {copied === "left" ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => replaceTexts({ left: "" }, t.cleared)}
                    disabled={!hydrated || !leftText}
                    aria-label={t.clearBefore}
                    title={t.clearBefore}
                  >
                    <X size={16} />
                  </button>
                </span>
              </div>
              <textarea
                ref={leftEditor}
                style={editorHeight ? { height: `${editorHeight}px` } : undefined}
                value={leftText}
                readOnly={!hydrated}
                onChange={(event) => setLeftText(event.target.value)}
                onScroll={(event) => syncEditorScroll(event.currentTarget, rightEditor.current)}
                placeholder={t.beforePlaceholder}
                aria-label={t.before}
                spellCheck={false}
              />
            </article>

            <button
              type="button"
              disabled={!hydrated}
              className="swap-button"
              onClick={swapTexts}
              aria-label={t.swap}
              title={t.swap}
            >
              <ArrowLeftRight size={16} aria-hidden="true" />
            </button>

            <article
              className={`sheet sheet-after ${dropTarget === "right" ? "is-drop-target" : ""}`}
              {...sheetDropHandlers("right")}
            >
              <div className="sheet-heading">
                <span className="side-dot side-dot-b" aria-hidden="true" />
                <span className="sheet-count">
                  <CountLabel count={result?.rightCount} t={t} />
                </span>
                <span className="sheet-actions">
                  <OpenFileButton
                    label={t.openAfter}
                    disabled={!hydrated}
                    onOpen={(file) => void openFile("right", file)}
                  />
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => copyText("right")}
                    disabled={!hydrated || !rightText}
                    aria-label={t.copyAfter}
                    title={t.copyAfter}
                  >
                    {copied === "right" ? <Check size={15} /> : <Copy size={15} />}
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => replaceTexts({ right: "" }, t.cleared)}
                    disabled={!hydrated || !rightText}
                    aria-label={t.clearAfter}
                    title={t.clearAfter}
                  >
                    <X size={16} />
                  </button>
                </span>
              </div>
              <textarea
                ref={rightEditor}
                style={editorHeight ? { height: `${editorHeight}px` } : undefined}
                value={rightText}
                readOnly={!hydrated}
                onChange={(event) => setRightText(event.target.value)}
                onScroll={(event) => syncEditorScroll(event.currentTarget, leftEditor.current)}
                placeholder={t.afterPlaceholder}
                aria-label={t.after}
                spellCheck={false}
              />
            </article>
          </div>

        </section>
      </div>

      <div className="page">
        <div className="compare-options">
          <div className="option-group">
            <span className="option-label" id="whitespace-label">
              {t.whitespace}
            </span>
            <div className="segmented" role="group" aria-labelledby="whitespace-label">
              {WHITESPACE_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={!hydrated}
                  aria-pressed={whitespace === mode}
                  title={whitespaceOptions[mode].title}
                  onClick={() => setWhitespace(mode)}
                >
                  {whitespaceOptions[mode].label}
                </button>
              ))}
            </div>
            <ToggleButton
              label={t.ignoreCase}
              title={t.ignoreCaseTitle}
              pressed={ignoreCase}
              disabled={!hydrated}
              onClick={() => setIgnoreCase(!ignoreCase)}
            />
          </div>
          <div className="option-group">
            <ToggleButton
              label={t.keepText}
              title={t.keepTextTitle}
              pressed={keepText}
              disabled={!hydrated}
              onClick={toggleKeepText}
            />
            <button
              type="button"
              disabled={!hydrated}
              className="text-button"
              onClick={clearTexts}
            >
              <RotateCcw size={14} aria-hidden="true" />
              {t.startOver}
            </button>
          </div>
        </div>

        <section className="changes" aria-label={t.changes} aria-busy={pending}>
          <div className="changes-heading">
            <div className="changes-title">
              <h2>{t.changes}</h2>
              {changedRows > 0 ? (
                <div className="change-summary" aria-label={t.changeSummaryLabel}>
                  <span>{t.changedLines(changedRows)}</span>
                  <span className="tally" aria-label={`${t.before}: ${result?.removedLines ?? 0}`} role="img">
                    <span className="side-dot side-dot-a" />
                    {result?.removedLines ?? 0}
                  </span>
                  <span className="tally" aria-label={`${t.after}: ${result?.addedLines ?? 0}`} role="img">
                    <span className="side-dot side-dot-b" />
                    {result?.addedLines ?? 0}
                  </span>
                </div>
              ) : null}
              {pending && result ? (
                <span className="changes-pending" role="status">
                  <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />
                  {t.computing}
                </span>
              ) : null}
            </div>
            <div className="view-options">
              <ToggleButton
                label={t.wrapLines}
                pressed={wrapLines}
                disabled={!hydrated}
                onClick={() => setWrapLines(!wrapLines)}
              />
              <ToggleButton
                label={t.foldUnchanged}
                title={t.foldUnchangedTitle}
                pressed={foldUnchanged}
                disabled={!hydrated}
                onClick={() => {
                  setFoldPreference(!foldUnchanged);
                  setExpandedFolds(new Set());
                }}
              />
              {/* While a diff is pending, the rows don't match the text yet. */}
              <button
                type="button"
                className="icon-button"
                disabled={!hydrated || pending || changedRows === 0}
                onClick={() => copyText("patch")}
                aria-label={t.copyPatch}
                title={t.copyPatch}
              >
                {copied === "patch" ? <Check size={15} /> : <FileDiff size={15} />}
              </button>
              <button
                type="button"
                className="icon-button"
                disabled={!hydrated || pending || changedRows === 0}
                onClick={downloadPatch}
                aria-label={t.downloadPatch}
                title={t.downloadPatch}
              >
                <Download size={15} />
              </button>
            </div>
          </div>

          <div className="diff-frame">{diffContent}</div>

          {changeStarts.length > 1 ? (
            <div className="change-nav" role="group" aria-label={t.changeNavigation}>
              <span aria-live="polite">
                {currentChange === null
                  ? t.changeCount(changeStarts.length)
                  : `${currentChange + 1} / ${changeStarts.length}`}
              </span>
              <button
                type="button"
                className="icon-button"
                disabled={!hydrated}
                onClick={() => visitChange(-1)}
                aria-label={t.previousChange}
                title={t.previousChange}
              >
                <ChevronUp size={17} />
              </button>
              <button
                type="button"
                className="icon-button"
                disabled={!hydrated}
                onClick={() => visitChange(1)}
                aria-label={t.nextChange}
                title={t.nextChange}
              >
                <ChevronDown size={17} />
              </button>
            </div>
          ) : null}

          {changedRows > 0 ? (
            <div className="legend" aria-hidden="true">
              <span>
                <i className="legend-swatch legend-line" />
                {t.changedLineKey}
              </span>
              <span>
                <i className="legend-swatch legend-words" />
                {t.changedWordsKey}
              </span>
            </div>
          ) : null}
        </section>
      </div>

      <footer className="colophon">
        <p>{t.privacy}</p>
      </footer>
      <Toaster position="bottom-center" richColors theme={theme} />
    </main>
  );
}
