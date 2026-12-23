const LINGER_MS = 1_000;
/** How close to the edge the mouse has to come to show a scrollbar. */
const REACH = 24;
const INSET = 2;
const MIN_THUMB = 32;
/** For the browsers that report wheel movement in lines. */
const WHEEL_LINE = 26;

const AXES = {
  y: {
    client: "clientHeight",
    size: "scrollHeight",
    position: "scrollTop",
    pointer: "clientY",
    length: "height",
  },
  x: {
    client: "clientWidth",
    size: "scrollWidth",
    position: "scrollLeft",
    pointer: "clientX",
    length: "width",
  },
} as const;

type Axis = keyof typeof AXES;

/** Whether scrollbars take up space, as on Windows, instead of floating. */
function scrollbarsTakeSpace() {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;width:50px;height:50px;overflow:scroll;scrollbar-width:thin";
  document.body.append(probe);
  const takesSpace = probe.offsetWidth > probe.clientWidth;
  probe.remove();
  return takesSpace;
}

/**
 * Replaces scrollbars that take up space with ones that float over the text.
 * They show while the text scrolls or the mouse is near the edge. `isLeading`
 * tells if a scroll is the person's own, not one that follows the other side.
 */
export function addOverlayScrollbars(
  container: HTMLElement,
  scroller: HTMLElement,
  isLeading: () => boolean,
) {
  if (!scrollbarsTakeSpace()) return () => {};
  const listeners = new AbortController();
  const { signal } = listeners;
  const thumbs = {} as Record<Axis, HTMLElement>;
  let timer = 0;
  let near = false;
  let dragging = false;

  const measure = (axis: Axis) => {
    const { client, size, position } = AXES[axis];
    const track = scroller[client] - 2 * INSET;
    const range = scroller[size] - scroller[client];
    const length = Math.min(
      track,
      Math.max(MIN_THUMB, (track * scroller[client]) / scroller[size]),
    );
    const travel = track - length;
    return { range, length, travel, offset: range > 0 ? (scroller[position] / range) * travel : 0 };
  };

  const place = () => {
    for (const axis of ["x", "y"] as const) {
      const { range, length, offset } = measure(axis);
      const { style } = thumbs[axis];
      style.display = range > 0 ? "" : "none";
      style[AXES[axis].length] = `${length}px`;
      const x = scroller.offsetLeft + (axis === "x" ? INSET + offset : scroller.clientWidth);
      const y = scroller.offsetTop + (axis === "y" ? INSET + offset : scroller.clientHeight);
      style.transform = `translate(${x}px, ${y}px)`;
    }
  };

  const show = () => {
    place();
    container.dataset.scrollbars = "visible";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!near && !dragging) container.dataset.scrollbars = "hidden";
    }, LINGER_MS);
  };

  const setNear = (value: boolean) => {
    if (near === value) return;
    near = value;
    show();
  };

  for (const axis of ["x", "y"] as const) {
    const { position, pointer } = AXES[axis];
    const thumb = document.createElement("div");
    thumb.className = `scroll-thumb scroll-thumb-${axis}`;
    thumb.setAttribute("aria-hidden", "true");
    thumbs[axis] = thumb;
    container.append(thumb);

    let grabbedAt = 0;
    thumb.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0) return;
        thumb.setPointerCapture(event.pointerId);
        dragging = true;
        grabbedAt = event[pointer] - measure(axis).offset;
      },
      { signal },
    );
    // Keeps the focus and the selection in the text.
    thumb.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    thumb.addEventListener(
      "pointermove",
      (event) => {
        if (!thumb.hasPointerCapture(event.pointerId)) return;
        const { range, travel } = measure(axis);
        if (travel > 0) scroller[position] = ((event[pointer] - grabbedAt) / travel) * range;
      },
      { signal },
    );
    thumb.addEventListener(
      "lostpointercapture",
      () => {
        dragging = false;
        show();
      },
      { signal },
    );
    // The thumb lies outside the scroller, so the wheel wouldn't reach it.
    thumb.addEventListener(
      "wheel",
      (event) => {
        if (event.ctrlKey) return;
        event.preventDefault();
        const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE : 1;
        scroller.scrollBy(event.deltaX * unit, event.deltaY * unit);
      },
      { passive: false, signal },
    );
  }

  scroller.addEventListener(
    "scroll",
    () => {
      if (isLeading()) show();
      else if (container.dataset.scrollbars === "visible") place();
    },
    { passive: true, signal },
  );
  container.addEventListener(
    "pointermove",
    (event) => {
      const { top, right, bottom } = scroller.getBoundingClientRect();
      setNear(
        event.pointerType === "mouse" &&
          event.clientY >= top &&
          ((measure("y").range > 0 && right - event.clientX <= REACH) ||
            (measure("x").range > 0 && bottom - event.clientY <= REACH)),
      );
    },
    { passive: true, signal },
  );
  container.addEventListener("pointerleave", () => setNear(false), { signal });
  container.dataset.scrollbars = "hidden";

  return () => {
    window.clearTimeout(timer);
    listeners.abort();
    for (const thumb of Object.values(thumbs)) thumb.remove();
    delete container.dataset.scrollbars;
  };
}
