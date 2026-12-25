"use client";

import {
  type DragEvent,
  type RefObject,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FolderOpen,
  LoaderCircle,
  LockKeyhole,
  Moon,
  Palette as PaletteIcon,
  SlidersHorizontal,
  Sun,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import { useInitialLocale } from "@/app/locale-provider";
import { useInitialPalette, useInitialTheme } from "@/app/theme-provider";
import { useDiff } from "@/app/use-diff";
import {
  type DetailedRow,
  type TextCount,
  type WhitespaceMode,
} from "@/lib/diff";
import type { Side } from "@/lib/align";
import { grammarFor, loadHighlighting } from "@/lib/code-highlight";
import {
  CODE_LANGUAGE_NAMES,
  CODE_LANGUAGES,
  type CodeLanguageChoice,
  detectLanguages,
  languageOfFile,
  type SideLanguages,
} from "@/lib/code-language";
import { CompareView, type CompareViewLabels } from "@/lib/compare-view";
import { findAdjacentChange, findChangeStarts } from "@/lib/diff-view";
import {
  isLocale,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  type Locale,
} from "@/lib/locale";
import {
  type Palette,
  PALETTE_BAR_COLORS,
  PALETTE_COOKIE_KEY,
  PALETTES,
} from "@/lib/palette";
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
// Below this width the bars can't hold every option, so they move to a panel.
const COMPACT_SCREEN_QUERY = "(max-width: 1239px)";
// Focusing an editor on a touch screen would bring up the keyboard.
const MOUSE_QUERY = "(hover: hover) and (pointer: fine)";
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
const SAVE_DEBOUNCE_MS = 300;
const UNDO_TOAST_ID = "undo-replaced-text";
const UNDO_TOAST_MS = 10_000;
const PATCH_FILE_NAME = "changes.patch";
const NO_ROWS: DetailedRow[] = [];
let sessionLocale: Locale | null = null;

const EMPTY_TEXTS: Texts = { left: "", right: "" };
const NO_LANGUAGES: SideLanguages = { left: null, right: null };
const EXAMPLE_TEXTS: Record<Locale, Texts> = {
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
    name: "At Hand",
    title: "At Hand — Compare Two Texts",
    description:
      "Paste two texts and see exactly where they differ, line by line and word by word. Runs entirely in your browser.",
    headline: "Compare text",
    privacy: "Processed locally",
    languageLabel: "Language",
    colors: "Colors",
    paletteNames: {
      mauve: "Rose · Mauve",
      sage: "Apricot · Sage",
      oat: "Teal · Oat",
      mist: "Sand · Mist",
      lavender: "Moss · Lavender",
    } satisfies Record<Palette, string>,
    switchToDark: "Use dark theme",
    switchToLight: "Use light theme",
    workspaceLabel: "Compare texts",
    before: "Text A",
    after: "Text B",
    placeholder: "Paste text or drop a file…",
    showExample: "See an example",
    clearBefore: "Clear Text A",
    clearAfter: "Clear Text B",
    copyBefore: "Copy Text A",
    copyAfter: "Copy Text B",
    open: "Open",
    copy: "Copy",
    copiedLabel: "Copied",
    clear: "Clear",
    swapShort: "Swap",
    previousShort: "Previous",
    nextShort: "Next",
    options: "Options",
    dropFile: "Drop to open",
    searchPhrases: {},
    swap: "Swap Text A and Text B",
    startOver: "Clear all",
    openBefore: "Open a file as Text A",
    openAfter: "Open a file as Text B",
    cleared: "Text cleared",
    fileOpened: (name: string) => `Opened ${name}`,
    extraFilesIgnored: "Only the first two files were opened.",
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
    copyPatch: "Copy patch",
    downloadPatch: "Download patch",
    changeNavigation: "Jump between differences",
    previousChange: "Previous difference",
    nextChange: "Next difference",
    changeCount: (count: number) =>
      `${count.toLocaleString("en")} ${count === 1 ? "difference" : "differences"}`,
    changePosition: (index: number, count: number) =>
      `${index.toLocaleString("en")} of ${count.toLocaleString("en")}`,
    linesDiffer: (count: number) => ` · ${count.toLocaleString("en")} differ`,
    whitespace: "Whitespace",
    whitespaceExact: "Exact",
    whitespaceExactTitle: "Every space and tab counts",
    whitespaceAmount: "Ignore changes",
    whitespaceAmountTitle:
      "Treat runs of spaces and tabs as one and ignore trailing spaces, like git diff -b",
    whitespaceAll: "Ignore all",
    whitespaceAllTitle: "Leave spaces and tabs out of the comparison, like git diff -w",
    wrapLines: "Wrap lines",
    highlight: "Highlighting",
    highlightAuto: "Auto",
    highlightOff: "Off",
    highlightFailure: "Couldn’t load the highlighting",
    foldMatching: "Hide matching",
    foldMatchingTitle: "Show only the lines that differ",
    nothingToFold: "No matching lines to hide",
    computing: "Comparing…",
    waiting: "Add text to both sides",
    identical: "No differences",
    copyFailure: "Couldn’t copy",
    clipboardPermission:
      "Your browser blocked clipboard access. Select the text and copy it by hand.",
    textCount: (lines: number, characters: number) =>
      `${lines.toLocaleString("en")} ${lines === 1 ? "line" : "lines"} · ${characters.toLocaleString("en")} ${
        characters === 1 ? "char" : "chars"
      }`,
    showFolded: (count: number) =>
      `Show ${count.toLocaleString("en")} matching ${count === 1 ? "line" : "lines"}`,
  },
  "zh-CN": {
    name: "手边",
    title: "手边 · 文本对比",
    description:
      "粘贴两段文本，逐行、逐词标出差异。全部在浏览器本地完成，内容不会上传。",
    headline: "文本对比",
    privacy: "文本仅在本地处理",
    languageLabel: "语言",
    colors: "配色",
    paletteNames: {
      mauve: "藕粉 · 藕紫",
      sage: "杏色 · 鼠尾草",
      oat: "青灰 · 燕麦",
      mist: "沙色 · 雾蓝",
      lavender: "苔绿 · 灰紫",
    } satisfies Record<Palette, string>,
    switchToDark: "切换到深色",
    switchToLight: "切换到浅色",
    workspaceLabel: "文本对比",
    before: "文本 A",
    after: "文本 B",
    placeholder: "粘贴文本，或拖入文件…",
    showExample: "看示例",
    clearBefore: "清空文本 A",
    clearAfter: "清空文本 B",
    copyBefore: "复制文本 A",
    copyAfter: "复制文本 B",
    open: "打开",
    copy: "复制",
    copiedLabel: "已复制",
    clear: "清空",
    swapShort: "对调",
    previousShort: "上一处",
    nextShort: "下一处",
    options: "选项",
    dropFile: "松开以打开",
    searchPhrases: {
      Find: "查找",
      Replace: "替换",
      next: "下一个",
      previous: "上一个",
      all: "全选",
      "match case": "区分大小写",
      regexp: "正则",
      "by word": "整词",
      replace: "替换",
      "replace all": "全部替换",
      close: "关闭",
      "current match": "当前匹配",
      "on line": "所在行",
      "replaced match on line $": "已替换第 $ 行的匹配",
      "replaced $ matches": "已替换 $ 处",
      "Go to line": "跳到行",
      go: "跳转",
    },
    swap: "对调文本 A 和文本 B",
    startOver: "全部清空",
    openBefore: "打开文件到文本 A",
    openAfter: "打开文件到文本 B",
    cleared: "已清空",
    fileOpened: (name: string) => `已打开 ${name}`,
    extraFilesIgnored: "一次最多打开两个文件，其余已忽略。",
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
    copyPatch: "复制 patch",
    downloadPatch: "下载 patch",
    changeNavigation: "在差异间跳转",
    previousChange: "上一处差异",
    nextChange: "下一处差异",
    changeCount: (count: number) => `${count} 处差异`,
    changePosition: (index: number, count: number) => `第 ${index} 处，共 ${count} 处`,
    linesDiffer: (count: number) => ` · ${count} 行不同`,
    whitespace: "空白字符",
    whitespaceExact: "严格比较",
    whitespaceExactTitle: "每个空格和制表符都参与比较",
    whitespaceAmount: "忽略数量",
    whitespaceAmountTitle: "连续空白视为一个，并忽略行尾空白（同 git diff -b）",
    whitespaceAll: "全部忽略",
    whitespaceAllTitle: "完全不比较空格和制表符（同 git diff -w）",
    wrapLines: "自动换行",
    highlight: "代码高亮",
    highlightAuto: "自动",
    highlightOff: "关闭",
    highlightFailure: "无法加载代码高亮",
    foldMatching: "隐藏相同行",
    foldMatchingTitle: "只显示有差异的行",
    nothingToFold: "没有可隐藏的相同行",
    computing: "对比中…",
    waiting: "两侧都有文本后开始对比",
    identical: "没有差异",
    copyFailure: "复制失败",
    clipboardPermission: "浏览器未允许访问剪贴板，请手动选中文本复制。",
    textCount: (lines: number, characters: number) =>
      `${lines} 行 · ${characters} 字`,
    showFolded: (count: number) => `展开 ${count} 行相同内容`,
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

/** Shows a color theme and remembers it for the next visit. */
function applyPalette(palette: Palette) {
  document.documentElement.dataset.palette = palette;
  document.cookie = `${PALETTE_COOKIE_KEY}=${palette}; Path=/; Max-Age=31536000; SameSite=Lax`;
  const { light, dark } = PALETTE_BAR_COLORS[palette];
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((meta) => {
      meta.content = meta.media.includes("dark") ? dark : light;
    });
}

function isCompactScreen() {
  return window.matchMedia(COMPACT_SCREEN_QUERY).matches;
}

function subscribeToScreenWidth(onStoreChange: () => void) {
  const query = window.matchMedia(COMPACT_SCREEN_QUERY);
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

/** Closes a panel on Escape or a press outside it and its button. */
function useDismiss(
  open: boolean,
  setOpen: (open: boolean) => void,
  panel: RefObject<HTMLElement | null>,
  button: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (panel.current?.contains(event.target)) return;
      if (button.current?.contains(event.target)) return;
      setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, setOpen, panel, button]);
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

/**
 * Stands in for the empty editors until they replace it, so that the page
 * arrives complete from the server.
 */
function StaticEditors({ t }: { t: Translation }) {
  return (["left", "right"] as const).map((side) => (
    <div
      key={side}
      className={`static-text static-text-${side}`}
      role="textbox"
      aria-readonly="true"
      aria-multiline="true"
      aria-label={side === "left" ? t.before : t.after}
    >
      <span className="static-number">1</span>
      <span className="static-placeholder">{t.placeholder}</span>
    </div>
  ));
}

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
  title,
  disabled,
  onOpen,
}: {
  label: string;
  title: string;
  disabled: boolean;
  onOpen: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        className="text-button"
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled}
        aria-label={title}
        title={title}
      >
        <FolderOpen size={15} aria-hidden="true" />
        {label}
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
  const compactScreen = useSyncExternalStore(
    subscribeToScreenWidth,
    isCompactScreen,
    () => false,
  );
  const [editedTexts, setEditedTexts] = useState<Texts>(EMPTY_TEXTS);
  const [languageChoice, setLanguageChoice] = useState<CodeLanguageChoice>("auto");
  /** What the names of the opened files say, while their texts are there. */
  const [fileLanguages, setFileLanguages] = useState(NO_LANGUAGES);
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
  const [foldMatching, setFoldMatching] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [palette, setPalette] = useState(useInitialPalette());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [copied, setCopied] = useState<"left" | "right" | "patch" | null>(null);
  const copiedTimer = useRef<number | undefined>(undefined);
  const optionsPanel = useRef<HTMLDivElement>(null);
  const optionsButton = useRef<HTMLButtonElement>(null);
  const palettePanel = useRef<HTMLDivElement>(null);
  const paletteButton = useRef<HTMLButtonElement>(null);
  const leftHost = useRef<HTMLDivElement>(null);
  const rightHost = useRef<HTMLDivElement>(null);
  const compareView = useRef<CompareView | null>(null);
  const [editorsReady, setEditorsReady] = useState(false);
  const t = translations[locale];
  const { left: leftText, right: rightText } = editedTexts;
  const empty = leftText === "" && rightText === "";

  // Saved text can only be read in the browser, so it fills the editors
  // right after hydration.
  if (hydrated && !savedTextsChecked) {
    setSavedTextsChecked(true);
    const saved = readSavedTexts();
    if (saved) {
      setKeepText(true);
      if (saved.texts) setEditedTexts(saved.texts);
    }
  }

  const editText = (side: Side, text: string, replaced: boolean) => {
    toast.dismiss(UNDO_TOAST_ID);
    if (replaced) setFileLanguages((languages) => ({ ...languages, [side]: null }));
    setEditedTexts((currentTexts) => ({
      ...currentTexts,
      [side]: text,
    }));
  };

  const { result, pending } = useDiff(
    leftText,
    rightText,
    whitespace,
    ignoreCase,
  );
  const rows = useMemo(() => result?.rows ?? [], [result]);
  const changedRows = result?.changedRows ?? 0;
  const changeStarts = useMemo(() => findChangeStarts(rows), [rows]);
  // A new result starts again from its first change.
  const currentChange = visitedChange?.rows === rows ? visitedChange.index : null;

  // With one side still empty, every line would count as a difference.
  const comparing = leftText !== "" && rightText !== "";
  const markedRows = comparing ? rows : NO_ROWS;
  const canFold = markedRows.length > changedRows;
  const differenceCount = comparing ? changeStarts.length : 0;

  const viewLabels = useMemo<CompareViewLabels>(
    () => ({
      names: { left: t.before, right: t.after },
      placeholder: t.placeholder,
      showFolded: t.showFolded,
      search: t.searchPhrases,
    }),
    [t],
  );
  const latestView = useRef({ editText, viewLabels, wrapLines, leftText, rightText });
  useLayoutEffect(() => {
    latestView.current = { editText, viewLabels, wrapLines, leftText, rightText };
  });

  // The editors need a browser. They take over from the server-rendered text
  // before the first paint after hydration.
  useLayoutEffect(() => {
    if (!savedTextsChecked || !leftHost.current || !rightHost.current) return;
    const latest = latestView.current;
    const view = new CompareView(
      { left: leftHost.current, right: rightHost.current },
      { left: latest.leftText, right: latest.rightText },
      latest.viewLabels,
      latest.wrapLines,
      (side, text, replaced) => latestView.current.editText(side, text, replaced),
    );
    compareView.current = view;
    // Ready for pasting, unless the person already went somewhere else.
    if (
      !latest.leftText &&
      !latest.rightText &&
      document.activeElement === document.body &&
      window.matchMedia(MOUSE_QUERY).matches
    ) {
      view.focus("left");
    }
    setEditorsReady(true);
    return () => {
      compareView.current = null;
      view.destroy();
    };
  }, [savedTextsChecked]);

  // Later changes to the view, in the order it needs them.
  useLayoutEffect(() => compareView.current?.setLabels(viewLabels), [viewLabels]);
  useLayoutEffect(() => compareView.current?.setWrapLines(wrapLines), [wrapLines]);
  useLayoutEffect(
    () =>
      compareView.current?.setTexts({ left: leftText, right: rightText }),
    [leftText, rightText],
  );
  useLayoutEffect(() => {
    // While a diff is pending, the rows don't match the text yet.
    if (!editorsReady || pending) return;
    compareView.current?.setRows(
      markedRows,
      { left: leftText, right: rightText },
      foldMatching,
    );
  }, [editorsReady, pending, markedRows, leftText, rightText, foldMatching]);

  // Judging the language can wait until the typed text is on screen.
  const textsToJudge = useDeferredValue(editedTexts);
  const detectedLanguages = useMemo(
    () => detectLanguages(textsToJudge, fileLanguages),
    [textsToJudge, fileLanguages],
  );
  const pickedLanguage = languageChoice === "none" ? null : languageChoice;
  const languages =
    pickedLanguage === "auto"
      ? detectedLanguages
      : { left: pickedLanguage, right: pickedLanguage };
  const leftGrammar = grammarFor(languages.left, textsToJudge.left);
  const rightGrammar = grammarFor(languages.right, textsToJudge.right);
  const picked = pickedLanguage !== null && pickedLanguage !== "auto";
  const { highlightFailure } = t;
  useEffect(() => {
    if (!editorsReady) return;
    let outdated = false;
    const load = (grammar: typeof leftGrammar) => (grammar ? loadHighlighting(grammar) : []);
    Promise.all([load(leftGrammar), load(rightGrammar)])
      .then(([left, right]) => {
        if (!outdated) compareView.current?.setHighlighting({ left, right });
      })
      .catch(() => {
        // Nobody asked for a guessed language, so it can fail quietly.
        if (!outdated && picked) toast.error(highlightFailure);
      });
    return () => {
      outdated = true;
    };
  }, [editorsReady, leftGrammar, rightGrammar, picked, highlightFailure]);

  useDismiss(optionsOpen, setOptionsOpen, optionsPanel, optionsButton);
  useDismiss(paletteOpen, setPaletteOpen, palettePanel, paletteButton);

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

  const selectPalette = (nextPalette: Palette) => {
    setPalette(nextPalette);
    applyPalette(nextPalette);
  };

  const toggleKeepText = () => {
    if (keepText) forgetSavedTexts();
    setKeepText(!keepText);
  };

  /** Replaces text in a way the browser's own undo can't restore. */
  const replaceTexts = (
    texts: Partial<Texts>,
    message: string,
    description?: string,
    files: Partial<SideLanguages> = {},
  ) => {
    const previousTexts = editedTexts;
    const previousLanguages = fileLanguages;
    setEditedTexts((currentTexts) => ({
      ...currentTexts,
      ...texts,
    }));
    setFileLanguages((currentLanguages) => ({
      left: "left" in texts ? (files.left ?? null) : currentLanguages.left,
      right: "right" in texts ? (files.right ?? null) : currentLanguages.right,
    }));
    toast(message, {
      id: UNDO_TOAST_ID,
      duration: UNDO_TOAST_MS,
      description,
      action: {
        label: t.undo,
        onClick: () => {
          setEditedTexts(previousTexts);
          setFileLanguages(previousLanguages);
        },
      },
    });
  };

  const readFile = async (file: File) => {
    if (file.size > MAX_TEXT_FILE_BYTES) {
      toast.error(t.fileFailure, { description: t.fileTooLarge(file.name) });
      return null;
    }
    try {
      const text = decodeTextFile(new Uint8Array(await file.arrayBuffer()));
      if (text !== null) return text;
      toast.error(t.fileFailure, { description: t.fileNotText(file.name) });
    } catch {
      toast.error(t.fileFailure);
    }
    return null;
  };

  const openFile = async (side: "left" | "right", file: File) => {
    const text = await readFile(file);
    if (text === null) return;
    replaceTexts({ [side]: text }, t.fileOpened(file.name), undefined, {
      [side]: languageOfFile(file.name),
    });
  };

  const openTwoFiles = async (
    leftFile: File,
    rightFile: File,
    description?: string,
  ) => {
    const left = await readFile(leftFile);
    const right = await readFile(rightFile);
    if (left === null || right === null) return;
    replaceTexts(
      { left, right },
      t.fileOpened(`${leftFile.name}, ${rightFile.name}`),
      description,
      { left: languageOfFile(leftFile.name), right: languageOfFile(rightFile.name) },
    );
  };

  const paneDropHandlers = (side: "left" | "right") => ({
    // Captured, because the editors would insert a dropped file themselves.
    onDragOverCapture: (event: DragEvent<HTMLElement>) => {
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
    onDropCapture: (event: DragEvent<HTMLElement>) => {
      setDropTarget(null);
      if (!hydrated || !carriesFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      const [first, second, third] = event.dataTransfer.files;
      if (first && second) {
        void openTwoFiles(first, second, third && t.extraFilesIgnored);
      } else if (first) {
        void openFile(side, first);
      }
    },
  });

  const visitChange = (step: 1 | -1) => {
    if (!differenceCount) return;
    const row = compareView.current?.cursorRow() ?? null;
    const index = findAdjacentChange(rows, changeStarts, row, step);
    setVisitedChange({ rows, index });
    compareView.current?.reveal(changeStarts[index]);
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

  const showExample = () => {
    setEditedTexts(EXAMPLE_TEXTS[locale]);
    // The button is about to disappear, and the focus with it.
    if (window.matchMedia(MOUSE_QUERY).matches) compareView.current?.focus("left");
  };

  const swapTexts = () => {
    toast.dismiss(UNDO_TOAST_ID);
    setEditedTexts({ left: rightText, right: leftText });
    setFileLanguages({ left: fileLanguages.right, right: fileLanguages.left });
  };

  const clearTexts = () => {
    if (!empty) replaceTexts({ left: "", right: "" }, t.cleared);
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

  const whitespaceOptions: Record<WhitespaceMode, { label: string; title: string }> = {
    none: { label: t.whitespaceExact, title: t.whitespaceExactTitle },
    amount: { label: t.whitespaceAmount, title: t.whitespaceAmountTitle },
    all: { label: t.whitespaceAll, title: t.whitespaceAllTitle },
  };

  const ruleOptions = (
    <>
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
      </div>
      <ToggleButton
        label={t.ignoreCase}
        title={t.ignoreCaseTitle}
        pressed={ignoreCase}
        disabled={!hydrated}
        onClick={() => setIgnoreCase(!ignoreCase)}
      />
    </>
  );

  const detectedNames = [
    ...new Set([detectedLanguages.left, detectedLanguages.right]),
  ].flatMap((language) => (language ? CODE_LANGUAGE_NAMES[language] : []));
  const highlightOption = (
    <div className="option-group">
      <label className="option-label" htmlFor="highlight-select">
        {t.highlight}
      </label>
      <select
        id="highlight-select"
        className="select"
        disabled={!hydrated}
        value={languageChoice}
        onChange={(event) => setLanguageChoice(event.target.value as CodeLanguageChoice)}
      >
        <option value="auto">{[t.highlightAuto, ...detectedNames].join(" · ")}</option>
        <option value="none">{t.highlightOff}</option>
        <hr />
        {CODE_LANGUAGES.map((language) => (
          <option key={language} value={language}>
            {CODE_LANGUAGE_NAMES[language]}
          </option>
        ))}
      </select>
    </div>
  );

  const viewOptions = (
    <>
      <ToggleButton
        label={t.wrapLines}
        pressed={wrapLines}
        disabled={!hydrated}
        onClick={() => setWrapLines(!wrapLines)}
      />
      <ToggleButton
        label={t.foldMatching}
        title={canFold ? t.foldMatchingTitle : t.nothingToFold}
        pressed={foldMatching}
        disabled={!hydrated || (!canFold && !foldMatching)}
        onClick={() => setFoldMatching(!foldMatching)}
      />
      <ToggleButton
        label={t.keepText}
        title={t.keepTextTitle}
        pressed={keepText}
        disabled={!hydrated}
        onClick={toggleKeepText}
      />
    </>
  );

  // While a diff is pending, the rows don't match the text yet.
  const patchDisabled = !hydrated || pending || changedRows === 0;
  const textActions = (
    <>
      <button
        type="button"
        className="text-button"
        disabled={patchDisabled}
        onClick={() => copyText("patch")}
      >
        {copied === "patch" ? (
          <Check size={15} aria-hidden="true" />
        ) : (
          <Copy size={15} aria-hidden="true" />
        )}
        {copied === "patch" ? t.copiedLabel : t.copyPatch}
      </button>
      <button
        type="button"
        className="text-button"
        disabled={patchDisabled}
        onClick={downloadPatch}
      >
        <Download size={15} aria-hidden="true" />
        {t.downloadPatch}
      </button>
      <button
        type="button"
        className="text-button"
        disabled={!hydrated || empty}
        onClick={clearTexts}
      >
        <Trash2 size={15} aria-hidden="true" />
        {t.startOver}
      </button>
    </>
  );

  let status;
  if (!comparing) {
    status = <span className="status-waiting">{t.waiting}</span>;
  } else if (!result || pending) {
    status = (
      <span className="status-main">
        <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
        {t.computing}
      </span>
    );
  } else if (changedRows === 0) {
    status = (
      <span className="status-main">
        <Check size={15} strokeWidth={2.5} aria-hidden="true" />
        {t.identical}
      </span>
    );
  } else {
    status = (
      <span className="status-main">
        {currentChange === null
          ? t.changeCount(differenceCount)
          : t.changePosition(currentChange + 1, differenceCount)}
      </span>
    );
  }

  const privacy = (
    <p className="privacy">
      <LockKeyhole size={13} aria-hidden="true" />
      <span>{t.privacy}</span>
    </p>
  );

  const pane = (side: Side) => {
    const isLeft = side === "left";
    const text = isLeft ? leftText : rightText;
    const differingLines = isLeft ? result?.removedLines : result?.addedLines;
    const copyLabel = isLeft ? t.copyBefore : t.copyAfter;
    const clearLabel = isLeft ? t.clearBefore : t.clearAfter;
    return (
      <section
        className={`pane pane-${isLeft ? "a" : "b"} ${
          dropTarget === side ? "is-drop-target" : ""
        }`}
        aria-label={isLeft ? t.before : t.after}
        {...paneDropHandlers(side)}
      >
        <div className="pane-heading">
          <span className="side-dot" aria-hidden="true" />
          <span className="pane-count">
            <CountLabel count={isLeft ? result?.leftCount : result?.rightCount} t={t} />
            {comparing && differingLines ? (
              <span className="pane-differences">{t.linesDiffer(differingLines)}</span>
            ) : null}
          </span>
          <div className="pane-actions">
            <OpenFileButton
              label={t.open}
              title={isLeft ? t.openBefore : t.openAfter}
              disabled={!hydrated}
              onOpen={(file) => void openFile(side, file)}
            />
            <button
              className="text-button"
              type="button"
              onClick={() => copyText(side)}
              disabled={!hydrated || !text}
              aria-label={copyLabel}
              title={copyLabel}
            >
              {copied === side ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
              {copied === side ? t.copiedLabel : t.copy}
            </button>
            <button
              className="text-button"
              type="button"
              onClick={() => replaceTexts({ [side]: "" }, t.cleared)}
              disabled={!hydrated || !text}
              aria-label={clearLabel}
              title={clearLabel}
            >
              <Trash2 size={15} aria-hidden="true" />
              {t.clear}
            </button>
          </div>
        </div>
        {isLeft && empty ? (
          <button
            type="button"
            className="example-button"
            disabled={!hydrated}
            onClick={showExample}
          >
            {t.showExample}
          </button>
        ) : null}
        <div className="pane-editor" ref={isLeft ? leftHost : rightHost} />
        {dropTarget === side ? <div className="drop-hint">{t.dropFile}</div> : null}
      </section>
    );
  };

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
      <header className="bar bar-top">
        <div className="brand">
          <LogoMark />
          <span className="wordmark">{t.name}</span>
          <div className="brand-text">
            <h1>{t.headline}</h1>
          </div>
        </div>
        {compactScreen ? null : (
          <div className="bar-options">
            {ruleOptions}
            <span className="bar-divider" aria-hidden="true" />
            {highlightOption}
          </div>
        )}
        <div className="bar-end">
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
            ref={paletteButton}
            type="button"
            disabled={!hydrated}
            className="icon-button"
            aria-label={t.colors}
            title={t.colors}
            aria-expanded={paletteOpen}
            aria-controls="palette-panel"
            onClick={() => setPaletteOpen(!paletteOpen)}
          >
            <PaletteIcon size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!hydrated}
            className="icon-button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? t.switchToLight : t.switchToDark}
            title={theme === "dark" ? t.switchToLight : t.switchToDark}
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
        {paletteOpen ? (
          <div
            ref={palettePanel}
            id="palette-panel"
            className="palette-panel"
            role="group"
            aria-label={t.colors}
          >
            {PALETTES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={palette === option}
                onClick={() => selectPalette(option)}
              >
                <span className="palette-swatch" data-palette={option} aria-hidden="true" />
                {t.paletteNames[option]}
                {palette === option ? <Check size={14} aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
        ) : null}
      </header>

      <div className="panes" aria-busy={pending}>
        {pane("left")}
        {pane("right")}
        <button
          type="button"
          disabled={!hydrated}
          className="swap-button"
          onClick={swapTexts}
          aria-label={t.swap}
          title={t.swap}
        >
          <ArrowLeftRight size={15} aria-hidden="true" />
          <span>{t.swapShort}</span>
        </button>
        {editorsReady ? null : <StaticEditors t={t} />}
      </div>

      <footer className="bar bar-bottom">
        <div className="change-nav" role="group" aria-label={t.changeNavigation}>
          <button
            type="button"
            className="nav-button"
            disabled={!hydrated || pending || differenceCount === 0}
            onClick={() => visitChange(-1)}
            aria-label={t.previousChange}
            title={t.previousChange}
          >
            <ChevronUp size={16} aria-hidden="true" />
            {t.previousShort}
          </button>
          <button
            type="button"
            className="nav-button"
            disabled={!hydrated || pending || differenceCount === 0}
            onClick={() => visitChange(1)}
            aria-label={t.nextChange}
            title={t.nextChange}
          >
            <ChevronDown size={16} aria-hidden="true" />
            {t.nextShort}
          </button>
        </div>
        <div className="status" role="status">
          {status}
        </div>
        {privacy}
        {compactScreen ? null : (
          <div className="bar-options">
            {viewOptions}
            <span className="bar-divider" aria-hidden="true" />
            {textActions}
          </div>
        )}
        <button
          ref={optionsButton}
          type="button"
          className="nav-button options-button"
          disabled={!hydrated}
          aria-expanded={optionsOpen}
          aria-controls="options-panel"
          onClick={() => setOptionsOpen(!optionsOpen)}
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          {t.options}
        </button>
        {compactScreen && optionsOpen ? (
          <div
            ref={optionsPanel}
            id="options-panel"
            className="options-panel"
            role="group"
            aria-label={t.options}
          >
            {ruleOptions}
            {highlightOption}
            {viewOptions}
            <div className="panel-actions">{textActions}</div>
            {privacy}
          </div>
        ) : null}
      </footer>
      <Toaster position="bottom-center" offset={72} mobileOffset={72} richColors theme={theme} />
    </main>
  );
}
