import { history, historyKeymap, isolateHistory, standardKeymap } from "@codemirror/commands";
import { search, searchKeymap } from "@codemirror/search";
import {
  Compartment,
  EditorState,
  type Extension,
  type Range,
  RangeSet,
  StateEffect,
  StateField,
  Transaction,
} from "@codemirror/state";
import {
  type BlockInfo,
  BlockType,
  Decoration,
  type DecorationSet,
  EditorView,
  GutterMarker,
  gutterLineClass,
  gutterWidgetClass,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder,
  WidgetType,
} from "@codemirror/view";

import {
  findUnevenRows,
  planSpacers,
  type RowRange,
  type Side,
  type Spacer,
} from "./align";
import type { DetailedRow } from "./diff";
import { buildDisplayItems } from "./diff-view";
import type { Texts } from "./saved-texts";

const SIDES = ["left", "right"] as const;
const FLASH_MS = 1_200;
const MAX_ALIGN_ROUNDS = 6;
const SCROLLBAR_LINGER_MS = 1_000;
/** How close to a scrollbar's edge the mouse has to come to show it. */
const SCROLLBAR_REACH = 24;

export type CompareViewLabels = {
  names: Texts;
  placeholder: string;
  showFolded: (count: number) => string;
  /** Translations of the search panel's own strings. */
  search: Record<string, string>;
};

const other = (side: Side): Side => (side === "left" ? "right" : "left");

class SpacerWidget extends WidgetType {
  constructor(
    readonly height: number,
    readonly kind: Spacer["kind"],
  ) {
    super();
  }

  eq(widget: SpacerWidget) {
    return widget.kind === this.kind && widget.height === this.height;
  }

  get estimatedHeight() {
    return this.height;
  }

  toDOM() {
    const element = document.createElement("div");
    element.className = `cm-spacer cm-spacer-${this.kind}`;
    element.style.height = `${this.height}px`;
    element.setAttribute("aria-hidden", "true");
    return element;
  }

  ignoreEvent() {
    return false;
  }
}

class FoldWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly firstLine: number,
    readonly lastLine: number,
    readonly onExpand: (firstLine: number, lastLine: number) => void,
  ) {
    super();
  }

  eq(widget: FoldWidget) {
    return (
      widget.label === this.label &&
      widget.firstLine === this.firstLine &&
      widget.lastLine === this.lastLine
    );
  }

  get estimatedHeight() {
    return 26;
  }

  toDOM() {
    // The editor doesn't count margins, so the space around it is padding.
    const element = document.createElement("div");
    element.className = "cm-fold";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = this.label;
    button.addEventListener("click", () => this.onExpand(this.firstLine, this.lastLine));
    element.append(button);
    return element;
  }
}

class ClassMarker extends GutterMarker {
  constructor(readonly elementClass: string) {
    super();
  }

  eq(marker: ClassMarker) {
    return marker.elementClass === this.elementClass;
  }
}

const changedLine = Decoration.line({ class: "cm-line-changed" });
const changedToken = Decoration.mark({ class: "cm-token-changed" });
const flashedLine = Decoration.line({ class: "cm-line-flash" });
const changedGutter = new ClassMarker("cm-line-changed");
const spacerGutters = {
  gap: new ClassMarker("cm-spacer-gap"),
  "fill-same": null,
  "fill-changed": new ClassMarker("cm-spacer-fill-changed"),
};

const setMarks = StateEffect.define<{
  marks: DecorationSet;
  gutter: RangeSet<GutterMarker>;
}>();
const setFolds = StateEffect.define<DecorationSet>();
const setSpacers = StateEffect.define<DecorationSet>();
const setFlash = StateEffect.define<DecorationSet>();

function decorationField(effect: typeof setFolds) {
  return StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(value, transaction) {
      let next = value.map(transaction.changes);
      for (const item of transaction.effects) if (item.is(effect)) next = item.value;
      return next;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}

const marksField = StateField.define<{
  marks: DecorationSet;
  gutter: RangeSet<GutterMarker>;
}>({
  create: () => ({ marks: Decoration.none, gutter: RangeSet.empty }),
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setMarks)) return effect.value;
    }
    if (!transaction.docChanged) return value;
    return {
      marks: value.marks.map(transaction.changes),
      gutter: value.gutter.map(transaction.changes),
    };
  },
  provide: (field) => [
    EditorView.decorations.from(field, (value) => value.marks),
    gutterLineClass.from(field, (value) => value.gutter),
  ],
});
const foldsField = decorationField(setFolds);
const spacersField = decorationField(setSpacers);
const flashField = decorationField(setFlash);

/** Marks a change made by the page rather than by typing in the editor. */
const fromPage = StateEffect.define<null>();

function buildMarks(state: EditorState, rows: DetailedRow[], side: Side) {
  const marks: Range<Decoration>[] = [];
  const gutter: Range<GutterMarker>[] = [];
  for (const row of rows) {
    const rowLine = row[side];
    if (row.kind !== "changed" || !rowLine) continue;
    const { from } = state.doc.line(rowLine.number);
    marks.push(changedLine.range(from));
    gutter.push(changedGutter.range(from));
    let position = from;
    for (const segment of row.segments?.[side] ?? []) {
      const end = position + segment.text.length;
      if (segment.kind !== "same" && end > position) {
        marks.push(changedToken.range(position, end));
      }
      position = end;
    }
  }
  return { marks: Decoration.set(marks), gutter: RangeSet.of(gutter) };
}

function textBlock(block: BlockInfo) {
  if (!Array.isArray(block.type)) return block;
  return (
    block.type.find(
      (part) => part.type === BlockType.Text || part.type === BlockType.WidgetRange,
    ) ?? block
  );
}

/** The position and height of a line or its fold, without the spacers around it. */
function lineBlock(view: EditorView, line: number) {
  return textBlock(view.lineBlockAt(view.state.doc.line(line).from));
}

function spacerDecorations(state: EditorState, spacers: Spacer[]) {
  return Decoration.set(
    spacers.map(({ line, height, kind }) => {
      const atEnd = line > state.doc.lines;
      return Decoration.widget({
        widget: new SpacerWidget(height, kind),
        block: true,
        side: atEnd ? 1 : -1,
      }).range(atEnd ? state.doc.length : state.doc.line(line).from);
    }),
  );
}

function sameSpacers(before: DecorationSet, after: DecorationSet) {
  if (before.size !== after.size) return false;
  const left = before.iter();
  const right = after.iter();
  while (left.value && right.value) {
    const leftWidget = left.value.spec.widget as SpacerWidget;
    const rightWidget = right.value.spec.widget as SpacerWidget;
    if (
      left.from !== right.from ||
      left.value.spec.side !== right.value.spec.side ||
      leftWidget.kind !== rightWidget.kind ||
      Math.abs(rightWidget.height - leftWidget.height) >= 0.1
    ) {
      return false;
    }
    left.next();
    right.next();
  }
  return true;
}

/**
 * Two text editors that show their differences in place. Spacers keep matching
 * lines level, so scrolling both to the same offset keeps them lined up.
 */
export class CompareView {
  readonly views: Record<Side, EditorView>;
  private rows: DetailedRow[] = [];
  private unevenRows: number[] = [];
  private rowsTexts: Texts | null = null;
  private texts: Texts;
  private fold = false;
  private labels: CompareViewLabels;
  /** Unfolded ranges of Text A, which stay open while the text is edited. */
  private expanded: { from: number; to: number }[] = [];
  /** The side the person is using. The other side follows its scrolling. */
  private activeSide: Side = "left";
  /** The side the cursor was last placed in, also after a button took the focus. */
  private cursorSide: Side | null = null;
  private alignFrame = 0;
  private flashTimer = 0;
  private readonly labelConfig = new Compartment();
  private readonly wrapConfig = new Compartment();
  private readonly cleanUps: (() => void)[] = [];

  constructor(
    hosts: Record<Side, HTMLElement>,
    texts: Texts,
    labels: CompareViewLabels,
    wrapLines: boolean,
    private readonly onEdit: (side: Side, text: string) => void,
  ) {
    this.texts = texts;
    this.labels = labels;
    const create = (side: Side) =>
      new EditorView({
        parent: hosts[side],
        state: EditorState.create({
          doc: texts[side],
          extensions: [
            marksField,
            foldsField,
            spacersField,
            flashField,
            EditorView.atomicRanges.of((view) => view.state.field(foldsField)),
            gutterWidgetClass.of((_view, widget) =>
              widget instanceof SpacerWidget ? spacerGutters[widget.kind] : null,
            ),
            lineNumbers(),
            highlightSpecialChars(),
            history(),
            search({ top: true }),
            keymap.of([...searchKeymap, ...historyKeymap, ...standardKeymap]),
            this.wrapConfig.of(wrapLines ? EditorView.lineWrapping : []),
            this.labelConfig.of(this.labelExtensions(side)),
            EditorView.updateListener.of((update) => {
              if (update.docChanged) {
                if (side === "left") this.mapExpanded(update.changes);
                const byPage = update.transactions.some((transaction) =>
                  transaction.effects.some((effect) => effect.is(fromPage)),
                );
                if (!byPage) {
                  this.activeSide = side;
                  this.cursorSide = side;
                  const text = update.state.doc.toString();
                  this.texts = { ...this.texts, [side]: text };
                  this.onEdit(side, text);
                }
              }
              if (update.selectionSet || (update.focusChanged && update.view.hasFocus)) {
                this.cursorSide = side;
              }
              const onlySpacers = update.transactions.some((transaction) =>
                transaction.effects.some((effect) => effect.is(setSpacers)),
              );
              if ((update.geometryChanged || update.viewportChanged) && !onlySpacers) {
                this.scheduleAlign();
              }
            }),
          ],
        }),
      });
    this.views = { left: create("left"), right: create("right") };

    for (const side of SIDES) {
      const { dom, scrollDOM, contentDOM } = this.views[side];
      const activate = () => {
        this.activeSide = side;
      };
      for (const type of ["wheel", "touchstart", "pointerdown", "keydown", "focusin"]) {
        dom.addEventListener(type, activate, { capture: true, passive: true });
      }
      const syncScroll = () => this.syncScroll();
      scrollDOM.addEventListener("scroll", syncScroll, { passive: true });
      this.cleanUps.push(this.autoHideScrollbar(side));
      // Redrawing around the text being composed can break an input method, so
      // the marks wait until it is done.
      const resume = () => window.setTimeout(() => this.render());
      contentDOM.addEventListener("compositionend", resume);
      this.cleanUps.push(() => {
        contentDOM.removeEventListener("compositionend", resume);
        scrollDOM.removeEventListener("scroll", syncScroll);
      });
    }
  }

  destroy() {
    window.cancelAnimationFrame(this.alignFrame);
    window.clearTimeout(this.flashTimer);
    for (const cleanUp of this.cleanUps) cleanUp();
    for (const side of SIDES) this.views[side].destroy();
  }

  /** Shows texts that didn't come from typing. `undoable` adds an undo step. */
  setTexts(texts: Texts, undoable: boolean) {
    for (const side of SIDES) {
      if (texts[side] === this.texts[side]) continue;
      const view = this.views[side];
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: texts[side] },
        effects: fromPage.of(null),
        annotations: [
          Transaction.addToHistory.of(undoable),
          isolateHistory.of("full"),
        ],
      });
      view.scrollDOM.scrollTop = 0;
      this.expanded = [];
      this.cursorSide = null;
    }
    this.texts = texts;
  }

  /** Shows a diff. It is ignored until the editors hold the texts it is for. */
  setRows(rows: DetailedRow[], texts: Texts, fold: boolean) {
    const foldChanged = fold !== this.fold;
    if (foldChanged) this.expanded = [];
    this.fold = fold;
    this.rows = rows;
    this.unevenRows = findUnevenRows(rows);
    this.rowsTexts = texts;
    this.render(foldChanged);
  }

  setLabels(labels: CompareViewLabels) {
    this.labels = labels;
    for (const side of SIDES) {
      this.views[side].dispatch({
        effects: this.labelConfig.reconfigure(this.labelExtensions(side)),
      });
    }
    this.render();
  }

  setWrapLines(wrapLines: boolean) {
    for (const side of SIDES) {
      this.views[side].dispatch({
        effects: this.wrapConfig.reconfigure(wrapLines ? EditorView.lineWrapping : []),
      });
    }
  }

  /** The row the cursor is in, or null if it was never placed in these texts. */
  cursorRow() {
    const side = this.cursorSide;
    if (!side) return null;
    const { doc, selection } = this.views[side].state;
    const line = doc.lineAt(selection.main.head).number;
    const index = this.rows.findIndex((row) => (row[side]?.number ?? 0) >= line);
    return index === -1 ? this.rows.length : index;
  }

  /** Moves the cursor to a run of differing rows and briefly highlights it. */
  reveal(start: number) {
    if (!this.isCurrent() || !this.rows[start]) return;
    let end = start;
    while (this.rows[end]?.kind === "changed") end += 1;
    const side: Side = this.rows[start].left ? "left" : "right";
    this.activeSide = side;
    for (const flashSide of SIDES) {
      const { doc } = this.views[flashSide].state;
      const lines = this.rows
        .slice(start, end)
        .flatMap((row) => row[flashSide]?.number ?? [])
        .map((line) => flashedLine.range(doc.line(line).from));
      this.views[flashSide].dispatch({ effects: setFlash.of(Decoration.set(lines)) });
    }
    window.clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => {
      for (const flashSide of SIDES) {
        this.views[flashSide].dispatch({ effects: setFlash.of(Decoration.none) });
      }
    }, FLASH_MS);

    const view = this.views[side];
    const line = view.state.doc.line(this.rows[start][side]!.number);
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, {
        y: "start",
        yMargin: view.scrollDOM.clientHeight / 3,
      }),
    });
  }

  /**
   * Shows the scrollbar only while this side scrolls or the mouse is near it,
   * because Windows draws it all the time. Its space stays, so nothing shifts.
   */
  private autoHideScrollbar(side: Side) {
    const { scrollDOM } = this.views[side];
    let timer = 0;
    let near = false;
    const show = () => {
      scrollDOM.dataset.scrollbar = "visible";
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!near) delete scrollDOM.dataset.scrollbar;
      }, SCROLLBAR_LINGER_MS);
    };
    const onScroll = () => {
      // The other side only follows.
      if (side === this.activeSide) show();
    };
    const setNear = (value: boolean) => {
      if (near === value) return;
      near = value;
      show();
    };
    const onPointerMove = (event: PointerEvent) => {
      const { right, bottom } = scrollDOM.getBoundingClientRect();
      setNear(
        event.pointerType === "mouse" &&
          ((scrollDOM.scrollHeight > scrollDOM.clientHeight &&
            right - event.clientX <= SCROLLBAR_REACH) ||
            (scrollDOM.scrollWidth > scrollDOM.clientWidth &&
              bottom - event.clientY <= SCROLLBAR_REACH)),
      );
    };
    const onPointerLeave = () => setNear(false);
    scrollDOM.addEventListener("scroll", onScroll, { passive: true });
    scrollDOM.addEventListener("pointermove", onPointerMove, { passive: true });
    scrollDOM.addEventListener("pointerleave", onPointerLeave);
    return () => {
      window.clearTimeout(timer);
      scrollDOM.removeEventListener("scroll", onScroll);
      scrollDOM.removeEventListener("pointermove", onPointerMove);
      scrollDOM.removeEventListener("pointerleave", onPointerLeave);
    };
  }

  private labelExtensions(side: Side): Extension {
    return [
      placeholder(this.labels.placeholder),
      EditorState.phrases.of(this.labels.search),
      EditorView.contentAttributes.of({
        "aria-label": this.labels.names[side],
        spellcheck: "false",
      }),
    ];
  }

  private isCurrent() {
    return (
      this.rowsTexts?.left === this.texts.left && this.rowsTexts.right === this.texts.right
    );
  }

  private isComposing() {
    return SIDES.some((side) => {
      const view = this.views[side];
      return view.composing || view.compositionStarted;
    });
  }

  private render(foldEverything = false) {
    if (!this.isCurrent() || this.isComposing()) return;
    const folds = this.buildFolds(foldEverything);
    for (const side of SIDES) {
      const view = this.views[side];
      view.dispatch({
        effects: [
          setMarks.of(buildMarks(view.state, this.rows, side)),
          setFolds.of(folds[side]),
        ],
      });
    }
    this.align();
  }

  private buildFolds(foldEverything: boolean) {
    const ranges: Record<Side, Range<Decoration>[]> = { left: [], right: [] };
    for (const item of buildDisplayItems(this.rows, this.fold)) {
      if (item.type === "row") continue;
      const first = this.rows[item.start];
      const last = this.rows[item.end - 1];
      const foldRanges = {} as Record<Side, { from: number; to: number }>;
      for (const side of SIDES) {
        const { doc } = this.views[side].state;
        foldRanges[side] = {
          from: doc.line(first[side]!.number).from,
          to: doc.line(last[side]!.number).to,
        };
      }
      const { from, to } = foldRanges.left;
      if (this.expanded.some((range) => range.from <= to && range.to >= from)) continue;
      // Folding the line being edited would take the cursor away.
      const editing = SIDES.some((side) => {
        const view = this.views[side];
        const { head } = view.state.selection.main;
        return (
          view.hasFocus && head >= foldRanges[side].from && head <= foldRanges[side].to
        );
      });
      if (editing && !foldEverything) {
        this.expanded.push({ from, to });
        continue;
      }
      const widget = new FoldWidget(
        this.labels.showFolded(item.end - item.start),
        first.left!.number,
        last.left!.number,
        this.expandFold,
      );
      for (const side of SIDES) {
        ranges[side].push(
          Decoration.replace({ widget, block: true }).range(
            foldRanges[side].from,
            foldRanges[side].to,
          ),
        );
      }
    }
    return { left: Decoration.set(ranges.left), right: Decoration.set(ranges.right) };
  }

  private readonly expandFold = (firstLine: number, lastLine: number) => {
    const { doc } = this.views.left.state;
    if (lastLine > doc.lines) return;
    this.expanded.push({ from: doc.line(firstLine).from, to: doc.line(lastLine).to });
    this.render(true);
  };

  private mapExpanded(changes: { mapPos: (position: number, assoc?: number) => number }) {
    this.expanded = this.expanded.map(({ from, to }) => ({
      from: changes.mapPos(from, -1),
      to: changes.mapPos(to, 1),
    }));
  }

  private scheduleAlign() {
    if (this.alignFrame) return;
    this.alignFrame = window.requestAnimationFrame(() => {
      this.alignFrame = 0;
      this.align();
    });
  }

  /**
   * Adding spacers changes which lines are drawn, and drawing lines replaces
   * their estimated heights with real ones, so this repeats until it settles.
   */
  private align() {
    if (!this.isCurrent() || this.isComposing()) return;
    for (let round = 0; round < MAX_ALIGN_ROUNDS; round += 1) {
      // Reading a position makes the editor measure what it just drew.
      for (const side of SIDES) this.views[side].elementAtHeight(0);
      const changed = this.placeSpacers();
      this.syncScroll();
      if (!changed) return;
    }
  }

  private placeSpacers() {
    const spacers = planSpacers(
      this.rows,
      this.unevenRows,
      { left: this.views.left.state.doc.lines, right: this.views.right.state.doc.lines },
      this.drawnRows(),
      (side, line) => lineBlock(this.views[side], line).height,
      this.views.left.defaultLineHeight,
    );
    let changed = false;
    for (const side of SIDES) {
      const view = this.views[side];
      const decorations = spacerDecorations(view.state, spacers[side]);
      if (sameSpacers(view.state.field(spacersField), decorations)) continue;
      view.dispatch({ effects: setSpacers.of(decorations) });
      changed = true;
    }
    return changed;
  }

  /** The rows that both editors have drawn, and so measured. */
  private drawnRows(): RowRange {
    const drawn = SIDES.map((side) => {
      const { state, viewport } = this.views[side];
      // A spacer can't go inside a fold.
      let from = viewport.from;
      state.field(foldsField).between(from, from, (_from, to) => {
        from = to + 1;
      });
      return {
        start: from > state.doc.length ? this.rows.length : this.rowAt(side, from),
        end: this.rowAt(side, viewport.to) + 1,
      };
    });
    return {
      start: Math.max(...drawn.map(({ start }) => start)),
      end: Math.min(...drawn.map(({ end }) => end)),
    };
  }

  private rowAt(side: Side, position: number) {
    const line = this.views[side].state.doc.lineAt(position).number;
    let low = 0;
    let high = this.rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      // Rows without a line on this side go with the next row that has one.
      let probe = middle;
      while (probe < high && !this.rows[probe][side]) probe += 1;
      if (probe === high || this.rows[probe][side]!.number >= line) high = middle;
      else low = probe + 1;
    }
    return low;
  }

  private syncScroll() {
    const source = this.views[this.activeSide];
    const target = this.views[other(this.activeSide)];
    if (Math.abs(target.scrollDOM.scrollLeft - source.scrollDOM.scrollLeft) > 0.5) {
      target.scrollDOM.scrollLeft = source.scrollDOM.scrollLeft;
    }
    // Until the diff is ready there are no rows to follow.
    if (!this.isCurrent()) return;
    const row = this.anchorRow(this.activeSide);
    if (!row) return;
    const offset =
      lineBlock(source, row[this.activeSide]!.number).top - source.scrollDOM.scrollTop;
    const top = lineBlock(target, row[other(this.activeSide)]!.number).top - offset;
    if (Math.abs(target.scrollDOM.scrollTop - top) >= 1) target.scrollDOM.scrollTop = top;
  }

  /** The first row on screen that has a line on both sides, or the one above. */
  private anchorRow(side: Side) {
    const view = this.views[side];
    const { scrollTop, clientHeight } = view.scrollDOM;
    const firstRow = this.rowAt(side, view.lineBlockAtHeight(scrollTop).from);
    const lastRow = this.rowAt(side, view.lineBlockAtHeight(scrollTop + clientHeight).from);
    for (let index = firstRow; index <= lastRow; index += 1) {
      const row = this.rows[index];
      if (row?.left && row.right) return row;
    }
    for (let index = firstRow - 1; index >= 0; index -= 1) {
      const row = this.rows[index];
      if (row.left && row.right) return row;
    }
    return null;
  }
}
