export type Texts = { left: string; right: string };

export const SAVED_TEXTS_KEY = "text-diff-tool-texts";

/**
 * Reads what an earlier visit saved. The entry exists only while the person
 * has chosen to keep their text; `texts` is null if they never edited it.
 */
export function readSavedTexts(): { texts: Texts | null } | null {
  try {
    const saved = window.localStorage.getItem(SAVED_TEXTS_KEY);
    if (saved === null) return null;
    const texts: unknown = JSON.parse(saved);
    if (
      typeof texts === "object" &&
      texts !== null &&
      "left" in texts &&
      "right" in texts &&
      typeof texts.left === "string" &&
      typeof texts.right === "string"
    ) {
      return { texts: { left: texts.left, right: texts.right } };
    }
    return { texts: null };
  } catch {
    return null;
  }
}

/** Returns false when the browser has no room or blocks storage. */
export function saveTexts(texts: Texts | null) {
  try {
    window.localStorage.setItem(SAVED_TEXTS_KEY, JSON.stringify(texts));
    return true;
  } catch {
    return false;
  }
}

export function forgetSavedTexts() {
  try {
    window.localStorage.removeItem(SAVED_TEXTS_KEY);
  } catch {
    // Nothing can be stored when storage is unavailable.
  }
}
