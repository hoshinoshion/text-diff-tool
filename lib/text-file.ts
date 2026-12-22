import type { Locale } from "./locale";

export const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024;

function decode(bytes: Uint8Array, encoding: string) {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Decodes a text file, or returns null when it looks binary. Files that are
 * neither UTF-8 nor marked as UTF-16 use the usual legacy encoding of the
 * interface language.
 */
export function decodeTextFile(bytes: Uint8Array, locale: Locale) {
  let text: string | null;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = decode(bytes, "utf-16le");
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = decode(bytes, "utf-16be");
  } else if (bytes.includes(0)) {
    text = null;
  } else {
    text =
      decode(bytes, "utf-8") ??
      (locale === "zh-CN" ? decode(bytes, "gb18030") : null) ??
      decode(bytes, "windows-1252");
  }

  // Textareas only hold LF line breaks.
  return text?.replace(/\r\n?/g, "\n") ?? null;
}
