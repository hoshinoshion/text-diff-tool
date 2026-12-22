"use client";

// Temporary: switches the colors of the right side in the preview, so that they
// can be compared in the real interface. Remove it, together with its CSS file,
// once a color is chosen.
import { useEffect, useState } from "react";

import "./color-picker.css";

const COLORS = [
  { id: "purple", name: "灰紫", swatch: "#ac97ca" },
  { id: "mauve", name: "藕紫", swatch: "#ba94b8" },
  { id: "oat", name: "燕麦", swatch: "#b59e83" },
  { id: "sage", name: "鼠尾草", swatch: "#97a991" },
  { id: "mist", name: "雾蓝", swatch: "#8aa7bb" },
];

export function ColorPicker({ disabled }: { disabled: boolean }) {
  const [color, setColor] = useState("purple");

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("right");
    if (COLORS.some(({ id }) => id === asked)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setColor(asked!);
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.right = color;
  }, [color]);

  return (
    <div className="color-picker" role="group" aria-label="右侧颜色">
      {COLORS.map(({ id, name, swatch }) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          aria-pressed={color === id}
          onClick={() => {
            setColor(id);
            window.history.replaceState(null, "", `?right=${id}`);
          }}
        >
          <i style={{ background: swatch }} aria-hidden="true" />
          {name}
        </button>
      ))}
    </div>
  );
}
