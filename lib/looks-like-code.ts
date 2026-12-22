const SAMPLE_LENGTH = 20_000;
const MIN_CODE_LINES = 4;
const CODE_LINE_PATTERN = /[{};]\s*$|^\s{2,}\S|^\s*<\/?\w/;

/** Whether to show the text in a monospaced font, judging by its first lines. */
export function looksLikeCode(text: string) {
  let codeLines = 0;
  for (const line of text.slice(0, SAMPLE_LENGTH).split("\n")) {
    if (CODE_LINE_PATTERN.test(line)) codeLines += 1;
    if (codeLines === MIN_CODE_LINES) return true;
  }
  return false;
}
