"use client";

import {
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";

import { Toaster } from "@/components/ui/sonner";
import type { ResultView } from "@/app/diff-content";
import { useInitialLocale } from "@/app/locale-provider";
import { INITIAL_PROGRESS, type Progress, ResultScreen } from "@/app/result-screen";
import { CheckboxSetting, SettingsMenu } from "@/app/settings-menu";
import { useInitialTheme } from "@/app/theme-provider";
import { EXAMPLE_TEXTS, translations } from "@/app/translations";
import { useDiff } from "@/app/use-diff";
import type { WhitespaceMode } from "@/lib/diff";
import { AUTO_FOLD_ROW_THRESHOLD } from "@/lib/diff-view";
import {
  isLocale,
  LANGUAGE_COOKIE_KEY,
  LANGUAGE_STORAGE_KEY,
  type Locale,
} from "@/lib/locale";
import { looksLikeCode } from "@/lib/looks-like-code";
import type { Side } from "@/lib/merge";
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
const SIDES: readonly Side[] = ["left", "right"];
const WHITESPACE_MODES: readonly WhitespaceMode[] = ["none", "amount", "all"];
const NARROW_SCREEN_QUERY = "(max-width: 760px)";
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
const SAVE_DEBOUNCE_MS = 300;
const UNDO_TOAST_ID = "undo";
const UNDO_TOAST_MS = 10_000;
const PATCH_FILE_NAME = "changes.patch";
const NO_TEXTS: Texts = { left: "", right: "" };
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
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled}
        aria-label={title}
      >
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

const otherSide = (side: Side): Side => (side === "left" ? "right" : "left");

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
  const [texts, setTexts] = useState<Texts>(NO_TEXTS);
  const [editing, setEditing] = useState(true);
  const [view, setView] = useState<ResultView>("read");
  const [keepText, setKeepText] = useState(false);
  const [savedTextsChecked, setSavedTextsChecked] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [whitespace, setWhitespace] = useState<WhitespaceMode>("none");
  const [wrapLines, setWrapLines] = useState(true);
  const [foldPreference, setFoldPreference] = useState<boolean | null>(null);
  const [dropTarget, setDropTarget] = useState<Side | null>(null);
  // Choices belong to one comparison. Going back to it, for example by
  // undoing a cleared text, brings them back.
  const [savedProgress, setSavedProgress] = useState<{
    comparison: string[];
    progress: Progress;
  } | null>(null);
  const leftEditor = useRef<HTMLTextAreaElement>(null);
  const rightEditor = useRef<HTMLTextAreaElement>(null);
  const syncedEditor = useRef<HTMLTextAreaElement | null>(null);
  const latestTexts = useRef(texts);
  const t = translations[locale];
  const { left: leftText, right: rightText } = texts;
  const ready = leftText !== "" && rightText !== "";
  const showsResult = ready && !editing;

  // Saved text can only be read in the browser, so it appears right after
  // hydration.
  if (hydrated && !savedTextsChecked) {
    setSavedTextsChecked(true);
    const saved = readSavedTexts();
    if (saved) {
      setKeepText(true);
      if (saved.texts) {
        setTexts(saved.texts);
        setEditing(false);
      }
    }
  }

  const { result, pending } = useDiff(
    leftText,
    rightText,
    whitespace,
    ignoreCase,
  );
  const rows = useMemo(() => result?.rows ?? [], [result]);
  const foldUnchanged = foldPreference ?? rows.length > AUTO_FOLD_ROW_THRESHOLD;
  const code = useMemo(
    () => looksLikeCode(leftText) || looksLikeCode(rightText),
    [leftText, rightText],
  );

  const comparison = useMemo(
    () => [leftText, rightText, whitespace, String(ignoreCase)],
    [leftText, rightText, whitespace, ignoreCase],
  );
  const progress = savedProgress?.comparison.every(
    (value, index) => value === comparison[index],
  )
    ? savedProgress.progress
    : INITIAL_PROGRESS;
  const updateProgress = useCallback(
    (next: Progress) => setSavedProgress({ comparison, progress: next }),
    [comparison],
  );

  // Reading a file takes a moment, in which the other text can change.
  useEffect(() => {
    latestTexts.current = texts;
  }, [texts]);

  useEffect(() => {
    if (!keepText) return;

    const save = () => {
      if (saveTexts(texts)) return;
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
  }, [keepText, texts, t.keepTextFailure, t.keepTextFailureDescription]);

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

  const toggleKeepText = () => {
    if (keepText) forgetSavedTexts();
    setKeepText(!keepText);
  };

  const showUndo = (message: string, undo: () => void) => {
    toast(message, {
      id: UNDO_TOAST_ID,
      duration: UNDO_TOAST_MS,
      action: { label: t.undo, onClick: undo },
    });
  };

  /** Shows the result once both texts are there, or moves on to the other one. */
  const continueAfterFilling = (next: Texts, side: Side) => {
    const other = otherSide(side);
    if (next[other]) setEditing(false);
    else (other === "left" ? leftEditor : rightEditor).current?.focus();
  };

  const editText = (side: Side, text: string, pasted: boolean) => {
    const next = { ...texts, [side]: text };
    const pastedIntoEmpty = pasted && texts[side] === "" && text !== "";
    toast.dismiss(UNDO_TOAST_ID);
    setTexts(next);
    if (pastedIntoEmpty) continueAfterFilling(next, side);
  };

  /** Replaces text in a way the browser's own undo can't restore. */
  const replaceTexts = (replacement: Partial<Texts>, message: string) => {
    const previousTexts = latestTexts.current;
    const wasEditing = editing;
    setTexts({ ...previousTexts, ...replacement });
    showUndo(message, () => {
      setTexts(previousTexts);
      setEditing(wasEditing);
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

  const openFile = async (side: Side, file: File) => {
    const text = await readFile(file);
    if (text === null) return;
    replaceTexts({ [side]: text }, t.fileOpened(file.name));
    if (text) continueAfterFilling({ ...latestTexts.current, [side]: text }, side);
  };

  const openTwoFiles = async (leftFile: File, rightFile: File) => {
    const left = await readFile(leftFile);
    const right = await readFile(rightFile);
    if (left === null || right === null) return;
    replaceTexts(
      { left, right },
      t.fileOpened(`${leftFile.name}, ${rightFile.name}`),
    );
    setEditing(false);
  };

  const dropHandlers = (side: Side) => ({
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

  const showExample = () => {
    toast.dismiss(UNDO_TOAST_ID);
    setTexts(EXAMPLE_TEXTS[locale]);
    setEditing(false);
  };

  const swapTexts = () => {
    toast.dismiss(UNDO_TOAST_ID);
    setTexts({ left: rightText, right: leftText });
  };

  const startOver = () => {
    replaceTexts(NO_TEXTS, t.cleared);
    setEditing(true);
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(t.copied, { duration: 2_000 });
    } catch {
      toast.error(t.copyFailure, {
        description: t.clipboardPermission,
      });
    }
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
    const position = source.scrollTop / (source.scrollHeight - source.clientHeight);
    const previousScrollTop = target.scrollTop;
    target.scrollTop = position * (target.scrollHeight - target.clientHeight);
    // Without movement no scroll event follows.
    if (target.scrollTop !== previousScrollTop) syncedEditor.current = target;
  };

  const whitespaceLabels: Record<WhitespaceMode, string> = {
    none: t.whitespaceExact,
    amount: t.whitespaceAmount,
    all: t.whitespaceAll,
  };
  const counts = { left: result?.leftCount, right: result?.rightCount };

  const settings = (
    <SettingsMenu label={t.settings} disabled={!hydrated}>
      <fieldset>
        <legend>{t.whitespace}</legend>
        {WHITESPACE_MODES.map((mode) => (
          <label key={mode}>
            <input
              type="radio"
              name="whitespace"
              checked={whitespace === mode}
              onChange={() => setWhitespace(mode)}
            />
            {whitespaceLabels[mode]}
          </label>
        ))}
      </fieldset>
      <hr />
      <CheckboxSetting
        label={t.ignoreCase}
        checked={ignoreCase}
        onChange={() => setIgnoreCase(!ignoreCase)}
      />
      {showsResult ? (
        <>
          <CheckboxSetting
            label={t.foldUnchanged}
            checked={foldUnchanged}
            onChange={() => setFoldPreference(!foldUnchanged)}
          />
          {view === "side" ? (
            <CheckboxSetting
              label={t.wrapLines}
              checked={wrapLines}
              onChange={() => setWrapLines(!wrapLines)}
            />
          ) : null}
        </>
      ) : null}
      <CheckboxSetting label={t.keepText} checked={keepText} onChange={toggleKeepText} />
      {showsResult ? (
        <>
          <hr />
          {/* While a diff is pending, the rows don't match the text yet. */}
          <button
            type="button"
            disabled={pending || !result?.changedRows}
            onClick={() => copyText(buildPatch(leftText, rightText, rows))}
          >
            {t.copyPatch}
          </button>
          <button
            type="button"
            disabled={pending || !result?.changedRows}
            onClick={downloadPatch}
          >
            {t.downloadPatch}
          </button>
        </>
      ) : null}
    </SettingsMenu>
  );

  return (
    <main
      className={`app ${showsResult ? "shows-result" : ""}`}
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
        {showsResult ? null : <h1>{t.toolName}</h1>}
        <p>{t.privacy}</p>
        <div className="masthead-actions">
          {showsResult ? (
            <button type="button" onClick={startOver}>
              {t.startOver}
            </button>
          ) : null}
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
          <button type="button" disabled={!hydrated} onClick={toggleTheme}>
            {theme === "dark" ? t.light : t.dark}
          </button>
        </div>
      </header>

      {showsResult ? (
        <ResultScreen
          result={result}
          pending={pending}
          progress={progress}
          view={view}
          code={code}
          wrapLines={wrapLines}
          foldUnchanged={foldUnchanged}
          narrow={narrowScreen}
          settings={settings}
          t={t}
          onProgress={updateProgress}
          onView={setView}
          onEdit={() => setEditing(true)}
          onChooseRest={(choices, side) => {
            updateProgress({ ...progress, choices });
            showUndo(t.restChosen(side), () => updateProgress(progress));
          }}
          onCopyMerged={(text) => void copyText(text)}
        />
      ) : (
        <>
          <div className="halves">
            {SIDES.map((side) => {
              const text = texts[side];
              const count = counts[side];
              return (
                <section
                  key={side}
                  className={`half half-${side} ${text ? "has-text" : ""} ${
                    dropTarget === side ? "is-drop-target" : ""
                  }`}
                  {...dropHandlers(side)}
                >
                  <label htmlFor={`editor-${side}`}>{t.text[side]}</label>
                  <textarea
                    id={`editor-${side}`}
                    ref={side === "left" ? leftEditor : rightEditor}
                    className={code ? "is-code" : ""}
                    value={text}
                    readOnly={!hydrated}
                    onChange={(event) =>
                      editText(
                        side,
                        event.target.value,
                        event.nativeEvent instanceof InputEvent &&
                          event.nativeEvent.inputType === "insertFromPaste",
                      )
                    }
                    onScroll={(event) =>
                      syncEditorScroll(
                        event.currentTarget,
                        side === "left" ? rightEditor.current : leftEditor.current,
                      )
                    }
                    placeholder={t.placeholder}
                    spellCheck={false}
                  />
                  <div className="half-actions">
                    <OpenFileButton
                      label={t.openFile}
                      title={t.openFileLabel(side)}
                      disabled={!hydrated}
                      onOpen={(file) => void openFile(side, file)}
                    />
                    {text ? (
                      <>
                        <button
                          type="button"
                          onClick={() => copyText(text)}
                          aria-label={t.copyLabel(side)}
                        >
                          {t.copy}
                        </button>
                        <button
                          type="button"
                          onClick={() => replaceTexts({ [side]: "" }, t.cleared)}
                          aria-label={t.clearLabel(side)}
                        >
                          {t.clear}
                        </button>
                        <span>{count ? t.textCount(count.lines, count.characters) : "…"}</span>
                      </>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
          <div className="start-bar">
            {settings}
            <button
              type="button"
              disabled={!hydrated || leftText !== "" || rightText !== ""}
              onClick={showExample}
            >
              {t.example}
            </button>
            <button
              type="button"
              disabled={!hydrated || (!leftText && !rightText)}
              onClick={swapTexts}
            >
              {t.swap}
            </button>
            <button
              type="button"
              className="primary"
              disabled={!hydrated || !ready}
              onClick={() => setEditing(false)}
            >
              {t.compare}
            </button>
          </div>
        </>
      )}
      <Toaster
        position="bottom-center"
        theme={theme}
        offset={{ bottom: showsResult ? 128 : 84 }}
        mobileOffset={{ bottom: showsResult ? 240 : 76 }}
      />
    </main>
  );
}
