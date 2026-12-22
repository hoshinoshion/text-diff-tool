"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

import { DiffContent, type ResultView } from "@/app/diff-content";
import type { Translation } from "@/app/translations";
import type { DetailedRow, DiffResult } from "@/lib/diff";
import { buildDisplayItems } from "@/lib/diff-view";
import {
  buildMergeDocument,
  type Choices,
  type Difference,
  type MergeDocument,
  mergeTexts,
  type Side,
} from "@/lib/merge";

// Rendering is the slow part for huge results, so rows appear in batches.
const RENDER_BATCH_SIZE = 1_500;
const LIST_BATCH_SIZE = 300;
const PREVIEW_LENGTH = 200;
const PREVIEW_CONTEXT_LENGTH = 14;
const DIFFERENCE_KINDS = ["both", "left", "right"] as const;

/** Which difference is current, and the sides chosen so far. */
export type Progress = { active: number; choices: Choices };

export const INITIAL_PROGRESS: Progress = { active: 0, choices: new Map() };

/** A side's text on one line. Null means that side has nothing here. */
function previewText(difference: Difference, side: Side, t: Translation) {
  const { kind, whole } = difference;
  if (kind !== "both" && kind !== side) return null;

  const text = difference[side];
  if (!whole) return text.trim() ? text.slice(0, PREVIEW_LENGTH) : t.spaces;
  const [line, ...others] = text.split("\n");
  const preview = line.trim().slice(0, PREVIEW_LENGTH) || t.blankLine;
  return others.length ? `${preview} … ${t.moreLines(others.length)}` : preview;
}

function previewContext(difference: Difference, document: MergeDocument) {
  if (difference.whole) return { before: "", after: "" };

  const parts = document.rowParts[difference.firstRow] ?? [];
  const index = parts.findIndex((part) => part.difference === difference.id);
  const before = parts[index - 1]?.left ?? "";
  const after = parts[index + 1]?.left ?? "";
  // Cutting before a space keeps words whole in languages that use them.
  const shortened = before.slice(-PREVIEW_CONTEXT_LENGTH);
  return {
    before:
      shortened === before ? before : `…${shortened.replace(/^[\p{Script=Latin}\d]*[\p{P}\s]?/u, "")}`,
    after: after.slice(0, PREVIEW_LENGTH),
  };
}

function describePlace(difference: Difference, rows: DetailedRow[], t: Translation) {
  const { kind, whole, firstRow, lastRow } = difference;
  const { left, right } = rows[firstRow];
  if (whole && kind !== "both") {
    return t.onlyLines(kind, rows[firstRow][kind]?.number ?? 0, rows[lastRow][kind]?.number ?? 0);
  }
  if (!left || !right) return "";
  return left.number === right.number
    ? t.sameLine(left.number)
    : t.bothLines(left.number, right.number);
}

/** Scrolls the current difference into view unless it already is. */
function revealDifference(container: HTMLElement, id: number) {
  const mark = container.querySelector(`[data-difference="${id}"]`);
  if (!mark) return;
  const area = container.getBoundingClientRect();
  // A difference that wraps is taller than one line; its start counts.
  const box = mark.getClientRects()[0] ?? mark.getBoundingClientRect();
  const visible =
    box.top >= area.top + 24 &&
    box.top <= area.bottom - 72 &&
    box.left >= area.left &&
    box.left <= area.right - 24;
  if (!visible) mark.scrollIntoView({ block: "center", inline: "center" });
}

export function ResultScreen({
  result,
  pending,
  progress,
  view,
  code,
  wrapLines,
  foldUnchanged,
  narrow,
  settings,
  t,
  onProgress,
  onView,
  onEdit,
  onChooseRest,
  onCopyMerged,
}: {
  result: DiffResult | null;
  /** While a large diff is pending, the result is from an earlier text. */
  pending: boolean;
  progress: Progress;
  view: ResultView;
  code: boolean;
  wrapLines: boolean;
  foldUnchanged: boolean;
  narrow: boolean;
  settings: ReactNode;
  t: Translation;
  onProgress: (progress: Progress) => void;
  onView: (view: ResultView) => void;
  onEdit: () => void;
  onChooseRest: (choices: Choices, side: Side) => void;
  onCopyMerged: (text: string) => void;
}) {
  const [expandedFolds, setExpandedFolds] = useState<ReadonlySet<string>>(() => new Set());
  const [renderLimit, setRenderLimit] = useState(RENDER_BATCH_SIZE);
  const [listLimit, setListLimit] = useState(LIST_BATCH_SIZE);
  // The difference last moved to. A new object scrolls to it again.
  const [target, setTarget] = useState<{ id: number } | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);

  const rows = useMemo(() => result?.rows ?? [], [result]);
  const document = useMemo(() => buildMergeDocument(rows), [rows]);
  const items = useMemo(
    () => buildDisplayItems(rows, foldUnchanged, expandedFolds),
    [rows, foldUnchanged, expandedFolds],
  );
  const visibleItems = useMemo(() => items.slice(0, renderLimit), [items, renderLimit]);
  const { differences } = document;
  const count = differences.length;
  const active = Math.min(progress.active, Math.max(count - 1, 0));
  const { choices } = progress;
  const current = differences.at(active);
  const complete = choices.size === count;

  const tally = useMemo(
    () =>
      DIFFERENCE_KINDS.map((kind) => ({
        kind,
        count: differences.filter((difference) => difference.kind === kind).length,
      })).filter((entry) => entry.count > 0),
    [differences],
  );

  const goTo = useCallback(
    (id: number, nextChoices: Choices = choices) => {
      const row = differences[id].firstRow;
      const position = items.findIndex((item) => item.type === "row" && item.index === row);
      setRenderLimit((limit) =>
        Math.max(limit, Math.ceil((position + 1) / RENDER_BATCH_SIZE) * RENDER_BATCH_SIZE),
      );
      setListLimit((limit) =>
        Math.max(limit, Math.ceil((id + 1) / LIST_BATCH_SIZE) * LIST_BATCH_SIZE),
      );
      setTarget({ id });
      onProgress({ active: id, choices: nextChoices });
    },
    [differences, items, choices, onProgress],
  );

  const step = useCallback(
    (offset: 1 | -1) => {
      if (count) goTo((active + offset + count) % count);
    },
    [active, count, goTo],
  );

  const choose = useCallback(
    (side: Side) => {
      if (pending || !count) return;
      const next = new Map(choices);
      if (next.get(active) === side) {
        next.delete(active);
        onProgress({ active, choices: next });
        return;
      }
      next.set(active, side);
      // Moves on to the next difference that still needs a choice.
      for (let offset = 1; offset < count; offset += 1) {
        const id = (active + offset) % count;
        if (!next.has(id)) {
          goTo(id, next);
          return;
        }
      }
      onProgress({ active, choices: next });
    },
    [active, choices, count, goTo, onProgress, pending],
  );

  const chooseRest = (side: Side) => {
    onChooseRest(
      new Map(differences.map(({ id }) => [id, choices.get(id) ?? side])),
      side,
    );
  };

  const expandFold = useCallback((key: string) => {
    setExpandedFolds((expanded) => new Set(expanded).add(key));
  }, []);
  const showMore = useCallback(() => {
    setRenderLimit((limit) => limit + RENDER_BATCH_SIZE);
  }, []);
  const select = useCallback((id: number) => goTo(id), [goTo]);

  useEffect(() => {
    if (!target) return;
    if (content.current) revealDifference(content.current, target.id);
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [target, view]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest("input, textarea")) return;
      const key = event.key.toLowerCase();
      if (key === "j") step(1);
      else if (key === "k") step(-1);
      else if (key === "1") choose("left");
      else if (key === "2") choose("right");
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [choose, step]);

  const context = current ? previewContext(current, document) : null;
  const choiceButton = (side: Side, shortcut: string) => {
    if (!current || !context) return null;
    const text = previewText(current, side, t);
    const chosen = choices.get(active) === side;
    return (
      <button
        type="button"
        className={`choice choice-${side}`}
        disabled={pending}
        aria-pressed={chosen}
        title={shortcut}
        onClick={() => choose(side)}
      >
        <small>
          {t.text[side]}
          {chosen ? <span>{t.chosenHere}</span> : null}
        </small>
        <strong>
          <span>{context.before}</span>
          {text ?? (current.whole ? <span>{t.nothing}</span> : null)}
          <span>{context.after}</span>
        </strong>
      </button>
    );
  };

  return (
    <>
      <div className="summary">
        <h1 aria-live="polite">
          {!result
            ? t.computing
            : count
              ? t.differenceCount(count)
              : t.identical}
        </h1>
        <p>
          {tally.map((entry) => (
            <span key={entry.kind}>{t.tally[entry.kind](entry.count)}</span>
          ))}
          {pending && result ? (
            <span role="status">
              <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
              {t.computing}
            </span>
          ) : null}
        </p>
        <div className="tools">
          <div className="view-switch" role="group" aria-label={t.viewLabel}>
            <button
              type="button"
              aria-pressed={view === "read"}
              onClick={() => onView("read")}
            >
              {t.read}
            </button>
            <button
              type="button"
              aria-pressed={view === "side"}
              onClick={() => onView("side")}
            >
              {t.sideBySide}
            </button>
          </div>
          <button type="button" onClick={onEdit}>
            {t.edit}
          </button>
          {settings}
        </div>
      </div>

      <div className={`workspace ${count ? "" : "is-identical"}`} aria-busy={pending}>
        {count ? (
          <nav className="difference-list" aria-label={t.differences} ref={list}>
            {differences.slice(0, listLimit).map((difference) => {
              const left = previewText(difference, "left", t);
              const right = previewText(difference, "right", t);
              const choice = choices.get(difference.id);
              return (
                <button
                  type="button"
                  key={difference.id}
                  aria-current={difference.id === active}
                  onClick={() => goTo(difference.id)}
                >
                  <b>{difference.id + 1}</b>
                  <span>
                    <span className="list-text">
                      {left === null ? null : <span className="mark-left">{left}</span>}{" "}
                      {right === null ? null : <span className="mark-right">{right}</span>}
                    </span>
                    <span className="list-place">
                      {describePlace(difference, rows, t)}
                      {choice ? <span>{t.chosen(choice)}</span> : null}
                    </span>
                  </span>
                </button>
              );
            })}
            {count > listLimit ? (
              <button
                type="button"
                className="fold"
                onClick={() => setListLimit(listLimit + LIST_BATCH_SIZE)}
              >
                {t.showMore(count - listLimit)}
              </button>
            ) : null}
          </nav>
        ) : null}
        {/* Scrollable areas need focus to scroll with the keyboard. */}
        <div className="content" ref={content} tabIndex={0} role="region" aria-label={t.toolName}>
          {result ? (
            <>
              {count ? null : <p className="identical">{t.identicalDescription}</p>}
              <DiffContent
                view={view}
                rows={rows}
                document={document}
                items={visibleItems}
                hiddenItemCount={items.length - visibleItems.length}
                active={active}
                choices={choices}
                code={code}
                wrapLines={wrapLines}
                narrow={narrow}
                t={t}
                onSelect={select}
                onExpandFold={expandFold}
                onShowMore={showMore}
              />
            </>
          ) : (
            <p className="identical" role="status">
              <LoaderCircle size={22} className="animate-spin" aria-label={t.computing} />
            </p>
          )}
        </div>
      </div>

      {count ? (
        <footer className="dock">
          <div className="dock-nav">
            <button type="button" onClick={() => step(-1)} title="K">
              {t.previous}
            </button>
            <span aria-live="polite">
              {active + 1} / {count}
            </span>
            <button type="button" onClick={() => step(1)} title="J">
              {t.next}
            </button>
          </div>
          {choiceButton("left", "1")}
          {choiceButton("right", "2")}
          <div className="dock-finish">
            <button
              type="button"
              className="primary"
              disabled={!complete || pending}
              onClick={() => onCopyMerged(mergeTexts(rows, document, choices))}
            >
              {complete ? t.copyMerged : t.progress(choices.size, count)}
            </button>
            <div className="dock-rest">
              {(["left", "right"] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  disabled={complete || pending}
                  onClick={() => chooseRest(side)}
                >
                  {t.chooseRest(side)}
                </button>
              ))}
            </div>
          </div>
        </footer>
      ) : null}
    </>
  );
}
