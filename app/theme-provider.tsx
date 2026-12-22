"use client";

import { createContext, useContext, type ReactNode } from "react";

import { DEFAULT_PALETTE, type Palette } from "@/lib/palette";
import type { Theme } from "@/lib/theme";

const InitialThemeContext = createContext<Theme | null>(null);
const InitialPaletteContext = createContext<Palette>(DEFAULT_PALETTE);

/**
 * Shares the choices saved in cookies: the light or dark theme, or null to
 * follow the system, and the color theme.
 */
export function ThemeProvider({
  children,
  initialTheme,
  initialPalette,
}: {
  children: ReactNode;
  initialTheme: Theme | null;
  initialPalette: Palette;
}) {
  return (
    <InitialThemeContext.Provider value={initialTheme}>
      <InitialPaletteContext.Provider value={initialPalette}>
        {children}
      </InitialPaletteContext.Provider>
    </InitialThemeContext.Provider>
  );
}

export function useInitialTheme() {
  return useContext(InitialThemeContext);
}

export function useInitialPalette() {
  return useContext(InitialPaletteContext);
}
