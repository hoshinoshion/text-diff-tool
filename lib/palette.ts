/**
 * The color themes. Each pairs a left and a right color, in a light and a dark
 * version. Their colors are in app/globals.css (the default) and app/themes.css.
 */
export const PALETTES = ["mauve", "sage", "oat", "mist", "lavender"] as const;

export type Palette = (typeof PALETTES)[number];

export const DEFAULT_PALETTE: Palette = "mauve";
export const PALETTE_COOKIE_KEY = "text-diff-tool-palette";

/** `--bar-bg` of each theme, which phones also show around the page. */
export const PALETTE_BAR_COLORS: Record<Palette, { light: string; dark: string }> = {
  mauve: { light: "#f3eef3", dark: "#272027" },
  sage: { light: "#eff0ee", dark: "#212320" },
  oat: { light: "#f2f0ed", dark: "#26221e" },
  mist: { light: "#eef0f3", dark: "#1f2327" },
  lavender: { light: "#f1eff4", dark: "#242129" },
};

export function isPalette(value: string | null | undefined): value is Palette {
  return PALETTES.some((palette) => palette === value);
}
