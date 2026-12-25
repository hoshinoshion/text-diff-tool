export const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024;

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

// Legacy text may hold a stray control character, compressed data holds many.
const MAX_CONTROL_BYTE_SHARE = 0.02;

// Chinese text stays well above this, also in traditional characters, and
// Western text that happens to be valid GB18030 is close to zero.
const MIN_COMMON_CHINESE_SHARE = 1 / 3;

// Line breaks, tabs and form feeds are the only controls expected in UTF-16
// text. Unassigned and private characters point to a wrong byte order.
const NOT_UTF16_TEXT = /[^\P{C}\t\n\v\f\r\p{Cf}]/u;

function decode(bytes: Uint8Array, encoding: string) {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function hasManyControlBytes(bytes: Uint8Array) {
  let count = 0;
  for (const byte of bytes) {
    if ((byte < 0x20 && (byte < 0x09 || byte > 0x0d)) || byte === 0x7f) count += 1;
  }
  return count > bytes.length * MAX_CONTROL_BYTE_SHARE;
}

/**
 * Tells Chinese from Western text in bytes that are valid GB18030. An accented
 * Western letter is usually followed by an ASCII one, which reads as a rare
 * character, while Chinese text consists mostly of common ones: the first
 * level of GB 2312 and its punctuation.
 */
function looksChinese(bytes: Uint8Array) {
  let characters = 0;
  let common = 0;
  let index = 0;
  while (index < bytes.length) {
    const lead = bytes[index];
    if (lead <= 0x80) {
      index += 1;
      continue;
    }
    const trail = bytes[index + 1];
    characters += 1;
    if (
      trail >= 0xa1 &&
      ((lead >= 0xa1 && lead <= 0xa3) || (lead >= 0xb0 && lead <= 0xd7))
    ) {
      common += 1;
    }
    // A digit in second place marks a four-byte character.
    index += trail >= 0x30 && trail <= 0x39 ? 4 : 2;
  }
  return common > 0 && common >= characters * MIN_COMMON_CHINESE_SHARE;
}

/** Decodes UTF-16 without a byte order mark, or returns null for other data. */
function decodeUnmarkedUtf16(bytes: Uint8Array) {
  if (bytes.length % 2) return null;

  const readable = (encoding: string) => {
    const text = decode(bytes, encoding);
    return text === null || NOT_UTF16_TEXT.test(text) ? null : text;
  };
  const littleEndian = readable("utf-16le");
  const bigEndian = readable("utf-16be");
  if (littleEndian === null || bigEndian === null) return littleEndian ?? bigEndian;

  // The high bytes of a text vary less than the low ones.
  const evenBytes = new Set<number>();
  const oddBytes = new Set<number>();
  for (let index = 0; index < bytes.length; index += 2) {
    evenBytes.add(bytes[index]);
    oddBytes.add(bytes[index + 1]);
  }
  if (evenBytes.size === oddBytes.size) {
    return evenBytes.has(0) && !oddBytes.has(0) ? bigEndian : littleEndian;
  }
  return evenBytes.size < oddBytes.size ? bigEndian : littleEndian;
}

/**
 * Decodes a text file, or returns null when it looks binary. The encoding is
 * judged by the content alone: UTF-8, UTF-16, GB18030 (which covers GBK), and
 * otherwise Windows-1252.
 */
export function decodeTextFile(bytes: Uint8Array) {
  let text: string | null;
  if (PDF_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    text = null;
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = decode(bytes, "utf-16le");
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = decode(bytes, "utf-16be");
  } else if (bytes.includes(0)) {
    text = decodeUnmarkedUtf16(bytes);
  } else {
    text = decode(bytes, "utf-8");
    if (text === null && !hasManyControlBytes(bytes)) {
      const chinese = decode(bytes, "gb18030");
      text =
        chinese !== null && looksChinese(bytes)
          ? chinese
          : decode(bytes, "windows-1252");
    }
  }

  // Textareas only hold LF line breaks.
  return text?.replace(/\r\n?/g, "\n") ?? null;
}
