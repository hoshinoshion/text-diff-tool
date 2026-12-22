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
  FolderOpen,
  Trash2,
  LoaderCircle,
  Moon,
  Sun,
} from "lucide-react";
import { toast } from "sonner";

import { type Translation, EXAMPLE_TEXTS, translations } from "@/app/translations";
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
  findDifferenceStarts,
  type DisplayItem,
} from "@/lib/diff-view";
import {
  isLocale,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  type Locale,
} from "@/lib/locale";
import { looksLikeCode } from "@/lib/looks-like-code";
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

function ColumnHeading({ side, t }: { side: "left" | "right"; t: Translation }) {
  return (
    <div className={`column-heading column-heading-${side}`}>
      {side === "left" ? t.textA : t.textB}
    </div>
  );
}

const DiffTable = memo(function DiffTable({
  rows,
  items,
  hiddenItemCount,
  wrapLines,
  unified,
  code,
  t,
  onExpandFold,
  onShowMore,
}: {
  rows: DetailedRow[];
  items: DisplayItem[];
  hiddenItemCount: number;
  wrapLines: boolean;
  unified: boolean;
  code: boolean;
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

  const wrapClass = `${wrapLines ? "wrap-lines" : "no-wrap-lines"} ${code ? "is-code" : ""}`;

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
            <ColumnHeading side="left" t={t} />
            <ColumnHeading side="right" t={t} />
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
              <ColumnHeading side={side} t={t} />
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
      <span className="toggle-box" aria-hidden="true">
        <Check size={11} strokeWidth={3} />
      </span>
      {label}
    </button>
  );
}

function OpenFileButton({
  label,
  description,
  disabled,
  onOpen,
}: {
  label: string;
  description: string;
  disabled: boolean;
  onOpen: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled}
        aria-label={description}
      >
        <FolderOpen size={16} aria-hidden="true" />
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

let rowOutlines: Animation[] = [];

/** Scrolls to a result row and briefly outlines it. */
function revealRow(rowIndex: number) {
  const cells = document.querySelectorAll<HTMLElement>(`[data-row="${rowIndex}"]`);
  if (!cells.length) return;
  window.scrollBy({
    top: cells[0].getBoundingClientRect().top - window.innerHeight / 3,
  });
  // Only the row visited last is outlined.
  for (const outline of rowOutlines) outline.cancel();
  rowOutlines = Array.from(cells, (cell) =>
    cell.animate(
      [
        { boxShadow: "inset 0 0 0 2px var(--ink)" },
        { boxShadow: "inset 0 0 0 2px var(--ink)", offset: 0.6 },
        { boxShadow: "inset 0 0 0 2px transparent" },
      ],
      { duration: 1_200 },
    ),
  );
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
  const [visitedDifference, setVisitedDifference] = useState<{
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
  const { left: leftText, right: rightText } = editedTexts ?? EXAMPLE_TEXTS[locale];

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
      right: (currentTexts ?? EXAMPLE_TEXTS[locale]).right,
    }));
  };

  const setRightText = (text: string) => {
    toast.dismiss(UNDO_TOAST_ID);
    setEditedTexts((currentTexts) => ({
      left: (currentTexts ?? EXAMPLE_TEXTS[locale]).left,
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
  const code = useMemo(
    () => looksLikeCode(leftText) || looksLikeCode(rightText),
    [leftText, rightText],
  );
  const changedRows = result?.changedRows ?? 0;
  const differenceStarts = useMemo(() => findDifferenceStarts(rows), [rows]);
  // A new result starts again from its first change.
  const currentDifference = visitedDifference?.rows === rows ? visitedDifference.index : null;

  const expandFold = useCallback((key: string) => {
    setExpandedFolds((current) => new Set(current).add(key));
  }, []);

  const showMoreRows = useCallback(() => {
    setRenderLimit((current) => current + RENDER_BATCH_SIZE);
  }, []);

  useEffect(() => {
    if (visitedDifference) revealRow(findDifferenceStarts(visitedDifference.rows)[visitedDifference.index]);
  }, [visitedDifference]);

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
      ...(currentTexts ?? EXAMPLE_TEXTS[locale]),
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

  const visitDifference = (step: 1 | -1) => {
    const count = differenceStarts.length;
    if (!count) return;
    const index =
      currentDifference === null
        ? step === 1
          ? 0
          : count - 1
        : (currentDifference + step + count) % count;
    const position = displayItems.findIndex(
      (item) => item.type === "row" && item.index === differenceStarts[index],
    );
    setRenderLimit((current) =>
      Math.max(
        current,
        Math.ceil((position + 1) / RENDER_BATCH_SIZE) * RENDER_BATCH_SIZE,
      ),
    );
    setVisitedDifference({ rows, index });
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

  const editors = [
    {
      side: "left",
      label: t.textA,
      text: leftText,
      count: result?.leftCount,
      editor: leftEditor,
      otherEditor: rightEditor,
      onText: setLeftText,
      open: t.openA,
      copy: t.copyA,
      clear: t.clearA,
    },
    {
      side: "right",
      label: t.textB,
      text: rightText,
      count: result?.rightCount,
      editor: rightEditor,
      otherEditor: leftEditor,
      onText: setRightText,
      open: t.openB,
      copy: t.copyB,
      clear: t.clearB,
    },
  ] as const;

  let diffContent;
  if (!result) {
    diffContent = (
      <div className="empty-state">
        <LoaderCircle size={20} className="animate-spin" aria-hidden="true" />
      </div>
    );
  } else if (rows.length === 0) {
    diffContent = <p className="empty-state">{t.waitingDescription}</p>;
  } else if (changedRows === 0) {
    diffContent = <p className="empty-state">{t.identicalDescription}</p>;
  } else {
    diffContent = (
      <DiffTable
        rows={rows}
        items={visibleItems}
        hiddenItemCount={displayItems.length - visibleItems.length}
        wrapLines={wrapLines}
        unified={narrowScreen}
        code={code}
        t={t}
        onExpandFold={expandFold}
        onShowMore={showMoreRows}
      />
    );
  }

  return (
    <main
      className="app"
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
      <header className="masthead">
        <div className="site-name">{t.siteName}</div>
        <h1>{t.headline}</h1>
        <p>{t.privacy}</p>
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
            onClick={toggleTheme}
            aria-label={theme === "dark" ? t.switchToLight : t.switchToDark}
          >
            {theme === "dark" ? (
              <Sun size={16} aria-hidden="true" />
            ) : (
              <Moon size={16} aria-hidden="true" />
            )}
            {theme === "dark" ? t.light : t.dark}
          </button>
        </div>
      </header>

      <section className="workbench" aria-label={t.workspaceLabel}>
        <div className="halves">
          {editors.map(({ side, label, text, count, editor, otherEditor, onText, ...labels }) => (
            <article
              key={side}
              className={`half half-${side} ${dropTarget === side ? "is-drop-target" : ""}`}
              {...sheetDropHandlers(side)}
            >
              <div className="half-heading">
                <label htmlFor={`editor-${side}`}>{label}</label>
                <div className="half-actions">
                  <OpenFileButton
                    label={t.openFile}
                    description={labels.open}
                    disabled={!hydrated}
                    onOpen={(file) => void openFile(side, file)}
                  />
                  <button
                    type="button"
                    onClick={() => copyText(side)}
                    disabled={!hydrated || !text}
                    aria-label={labels.copy}
                  >
                    {copied === side ? (
                      <Check size={16} aria-hidden="true" />
                    ) : (
                      <Copy size={16} aria-hidden="true" />
                    )}
                    {t.copy}
                  </button>
                  <button
                    type="button"
                    onClick={() => replaceTexts({ [side]: "" }, t.cleared)}
                    disabled={!hydrated || !text}
                    aria-label={labels.clear}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    {t.clear}
                  </button>
                </div>
              </div>
              <textarea
                id={`editor-${side}`}
                ref={editor}
                className={code ? "is-code" : ""}
                style={editorHeight ? { height: `${editorHeight}px` } : undefined}
                value={text}
                readOnly={!hydrated}
                onChange={(event) => onText(event.target.value)}
                onScroll={(event) => syncEditorScroll(event.currentTarget, otherEditor.current)}
                placeholder={t.placeholder}
                spellCheck={false}
              />
              <p className="half-count">
                <CountLabel count={count} t={t} />
              </p>
            </article>
          ))}
        </div>

        <div className="toolbar">
          <div className="whitespace-options">
            <span id="whitespace-label">{t.whitespace}</span>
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
          <ToggleButton
            label={t.keepText}
            title={t.keepTextTitle}
            pressed={keepText}
            disabled={!hydrated}
            onClick={toggleKeepText}
          />
          <div className="toolbar-end">
            <button type="button" disabled={!hydrated} onClick={swapTexts}>
              <ArrowLeftRight size={16} aria-hidden="true" />
              {t.swap}
            </button>
            <button
              type="button"
              disabled={!hydrated || (!leftText && !rightText)}
              onClick={clearTexts}
            >
              <Trash2 size={16} aria-hidden="true" />
              {t.startOver}
            </button>
          </div>
        </div>
      </section>

      <section className="result" aria-label={t.result} aria-busy={pending}>
        <div className="result-heading">
          <h2>
            {!result
              ? t.computing
              : differenceStarts.length
                ? t.differenceCount(differenceStarts.length)
                : rows.length
                  ? t.identical
                  : t.result}
          </h2>
          {pending && result ? (
            <span className="result-pending" role="status">
              <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
              {t.computing}
            </span>
          ) : null}
          {differenceStarts.length > 1 ? (
            <div className="difference-nav" role="group" aria-label={t.differenceNavigation}>
              <button type="button" disabled={!hydrated} onClick={() => visitDifference(-1)}>
                <ChevronUp size={16} aria-hidden="true" />
                {t.previous}
              </button>
              <span aria-live="polite">
                {currentDifference === null ? 0 : currentDifference + 1} /{" "}
                {differenceStarts.length}
              </span>
              <button type="button" disabled={!hydrated} onClick={() => visitDifference(1)}>
                <ChevronDown size={16} aria-hidden="true" />
                {t.next}
              </button>
            </div>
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
            disabled={!hydrated || pending || changedRows === 0}
            title={t.patchTitle}
            onClick={() => copyText("patch")}
          >
            {copied === "patch" ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Copy size={16} aria-hidden="true" />
            )}
            {t.copyPatch}
          </button>
          <button
            type="button"
            disabled={!hydrated || pending || changedRows === 0}
            title={t.patchTitle}
            onClick={downloadPatch}
          >
            <Download size={16} aria-hidden="true" />
            {t.downloadPatch}
          </button>
        </div>
        <div className="diff-frame">{diffContent}</div>
      </section>
      <Toaster position="bottom-center" theme={theme} />
    </main>
  );
}
