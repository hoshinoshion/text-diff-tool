"use client";

import { type ComponentPropsWithoutRef, memo, useRef } from "react";

import type { Translation } from "@/app/translations";
import type { DetailedRow } from "@/lib/diff";
import type { DisplayItem } from "@/lib/diff-view";
import {
  type Choices,
  markParts,
  type MergeDocument,
  type MergePart,
  type Side,
} from "@/lib/merge";

export type ResultView = "read" | "side";

const SIDES: readonly Side[] = ["left", "right"];

type RowProps = {
  row: DetailedRow;
  parts: MergePart[] | null;
  /** The current difference, when it is in this row. */
  active: number | null;
  /**
   * The side chosen for each part, such as ",left,". It is a string so that
   * choosing a side renders only the rows that show it again.
   */
  chosenSides: string;
  t: Translation;
};

function differenceClass(difference: number, active: number | null) {
  return `difference ${difference === active ? "is-active" : ""}`;
}

/** Both texts merged into one line, differences next to each other. */
const ReadingLine = memo(function ReadingLine({
  row,
  parts,
  active,
  chosenSides,
  continuesDifference,
  t,
}: RowProps & { continuesDifference: boolean }) {
  if (!parts) return <p>{row.left?.text}</p>;

  const chosen = chosenSides.split(",");
  const whole = !row.left || !row.right;
  const dropped = whole && chosen[0] !== "" && !row[chosen[0] as Side];
  if (dropped && continuesDifference) return null;

  return (
    <p>
      {parts.map((part, index) => {
        if (part.difference === null) return part.left;

        const side = chosen[index] as Side | "";
        let content;
        if (!side) {
          content = SIDES.map((each) => {
            if (whole ? !row[each] : !part[each]) return null;
            return (
              <span key={each} className={`mark-${each}`}>
                {part[each] || <small>{t.blankLine}</small>}
              </span>
            );
          });
        } else if (dropped || !part[side]) {
          content = (
            <span className="chosen-empty">{dropped || !whole ? t.nothing : t.blankLine}</span>
          );
        } else {
          content = <span className="chosen-text">{part[side]}</span>;
        }

        return (
          <span
            key={part.difference}
            className={differenceClass(part.difference, active)}
            data-difference={part.difference}
          >
            {content}
          </span>
        );
      })}
    </p>
  );
});

/** One text's version of a line. */
const LineCell = memo(function LineCell({
  row,
  parts,
  active,
  chosenSides,
  side,
}: Omit<RowProps, "t"> & { side: Side }) {
  const line = row[side];
  if (!line) return <div className="line-cell line-cell-empty" />;
  if (!parts) return <div className="line-cell">{line.text || " "}</div>;

  const chosen = chosenSides.split(",");
  return (
    <div className={`line-cell line-cell-${side}`}>
      {markParts(parts, row.segments?.[side], side).map(({ difference, pieces }, index) => {
        if (difference === null) return pieces.map((piece) => piece.text).join("");
        const notChosen = chosen[index] !== "" && chosen[index] !== side;
        return (
          <span
            key={difference}
            className={`${differenceClass(difference, active)} ${notChosen ? "is-not-chosen" : ""}`}
            data-difference={difference}
          >
            {pieces.map((piece, pieceIndex) =>
              piece.marked ? (
                <span key={pieceIndex} className={`mark-${side}`}>
                  {piece.text}
                </span>
              ) : (
                piece.text
              ),
            )}
          </span>
        );
      })}
      {line.text ? null : " "}
    </div>
  );
});

function LineNumber({ row, side }: { row: DetailedRow; side: Side }) {
  return <span className="line-number">{row[side]?.number}</span>;
}

/** Two panes that scroll sideways together, for lines that don't wrap. */
function ParallelPanes({ renderSide }: { renderSide: (side: Side) => React.ReactNode }) {
  const leftPane = useRef<HTMLDivElement>(null);
  const rightPane = useRef<HTMLDivElement>(null);
  const syncing = useRef(false);

  const syncScroll = (source: HTMLDivElement, target: HTMLDivElement | null) => {
    if (!target || syncing.current) return;
    syncing.current = true;
    target.scrollLeft = source.scrollLeft;
    window.requestAnimationFrame(() => {
      syncing.current = false;
    });
  };

  return (
    <div className="parallel-panes">
      {SIDES.map((side) => (
        <div
          className="line-pane"
          key={side}
          ref={side === "left" ? leftPane : rightPane}
          onScroll={(event) =>
            syncScroll(
              event.currentTarget,
              side === "left" ? rightPane.current : leftPane.current,
            )
          }
        >
          <div className="line-pane-content">{renderSide(side)}</div>
        </div>
      ))}
    </div>
  );
}

export const DiffContent = memo(function DiffContent({
  view,
  rows,
  document,
  items,
  hiddenItemCount,
  active,
  choices,
  code,
  wrapLines,
  narrow,
  t,
  onSelect,
  onExpandFold,
  onShowMore,
}: {
  view: ResultView;
  rows: DetailedRow[];
  document: MergeDocument;
  items: DisplayItem[];
  hiddenItemCount: number;
  active: number;
  choices: Choices;
  code: boolean;
  wrapLines: boolean;
  narrow: boolean;
  t: Translation;
  onSelect: (difference: number) => void;
  onExpandFold: (key: string) => void;
  onShowMore: () => void;
}) {
  const rowProps = (index: number) => {
    const parts = document.rowParts[index];
    return {
      row: rows[index],
      parts,
      active: parts?.some(({ difference }) => difference === active) ? active : null,
      chosenSides:
        parts
          ?.map(({ difference }) =>
            difference === null ? "" : (choices.get(difference) ?? ""),
          )
          .join(",") ?? "",
    };
  };

  const renderItems = (renderRow: (index: number) => React.ReactNode) =>
    items.map((item) =>
      item.type === "row" ? (
        renderRow(item.index)
      ) : (
        <button
          type="button"
          className="fold"
          key={`fold-${item.key}`}
          onClick={() => onExpandFold(item.key)}
        >
          {t.showFolded(item.end - item.start)}
        </button>
      ),
    );

  const containerProps: ComponentPropsWithoutRef<"div"> = {
    // Keyboard users move between differences with the buttons and the list,
    // so the marks in the text only need a click handler, shared by all.
    onClick: (event) => {
      if (!(event.target instanceof Element) || window.getSelection()?.toString()) return;
      const mark = event.target.closest<HTMLElement>("[data-difference]");
      if (mark) onSelect(Number(mark.dataset.difference));
    },
  };

  let content;
  if (view === "read") {
    content = (
      <div className={`reading ${code ? "is-code" : ""}`} {...containerProps}>
        {renderItems((index) => {
          const difference = document.rowParts[index]?.[0].difference ?? null;
          return (
            <ReadingLine
              key={index}
              {...rowProps(index)}
              continuesDifference={
                difference !== null && document.differences[difference].firstRow < index
              }
              t={t}
            />
          );
        })}
      </div>
    );
  } else if (narrow) {
    content = (
      <div
        className={`lines unified-lines ${code ? "is-code" : ""} ${wrapLines ? "" : "no-wrap"}`}
        {...containerProps}
      >
        <div className="unified-content">
          {renderItems((index) => {
            const props = rowProps(index);
            if (!props.parts) {
              return (
                <div className="unified-line" key={index}>
                  <LineNumber row={props.row} side="left" />
                  <LineNumber row={props.row} side="right" />
                  <LineCell {...props} side="right" />
                </div>
              );
            }
            return SIDES.map((side) =>
              props.row[side] ? (
                <div className="unified-line" key={`${index}-${side}`}>
                  {side === "right" ? <span /> : null}
                  <LineNumber row={props.row} side={side} />
                  {side === "left" ? <span /> : null}
                  <LineCell {...props} side={side} />
                </div>
              ) : null,
            );
          })}
        </div>
      </div>
    );
  } else {
    const heading = (side: Side) => (
      <div className={`side-heading side-heading-${side}`} key={side}>
        {t.text[side]}
      </div>
    );
    content = (
      <div className={`lines ${code ? "is-code" : ""}`} {...containerProps}>
        {wrapLines ? (
          <>
            <div className="side-headings">{SIDES.map(heading)}</div>
            {renderItems((index) => {
              const props = rowProps(index);
              return (
                <div className="line-row" key={index}>
                  <LineNumber row={props.row} side="left" />
                  <LineCell {...props} side="left" />
                  <LineNumber row={props.row} side="right" />
                  <LineCell {...props} side="right" />
                </div>
              );
            })}
          </>
        ) : (
          <ParallelPanes
            renderSide={(side) => (
              <>
                {heading(side)}
                {renderItems((index) => {
                  const props = rowProps(index);
                  return (
                    <div className="pane-line" key={index}>
                      <LineNumber row={props.row} side={side} />
                      <LineCell {...props} side={side} />
                    </div>
                  );
                })}
              </>
            )}
          />
        )}
      </div>
    );
  }

  return (
    <>
      {content}
      {hiddenItemCount > 0 ? (
        <button type="button" className="fold" onClick={onShowMore}>
          {t.showMore(hiddenItemCount)}
        </button>
      ) : null}
    </>
  );
});
