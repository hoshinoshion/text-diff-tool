import type { Locale } from "@/lib/locale";
import type { Side } from "@/lib/merge";
import type { Texts } from "@/lib/saved-texts";

export const EXAMPLE_TEXTS: Record<Locale, Texts> = {
  en: {
    left: `Eastside Library: Borrowing Rules
Each reader may borrow 5 books at a time, for 30 days.
Loans can be renewed once at the front desk, for another 15 days.
Overdue books are charged 10 cents a day.
Please do not write in books. Lost books must be paid for in full.
The reading room is open Tuesday to Sunday, 9:00 to 17:30.
Study desks are first come, first served.
Questions? Ask the librarian on duty.`,
    right: `Westside Library: Borrowing Rules
Each reader may borrow 8 books at a time, for 30 days.
Loans can be renewed twice at the front desk or online, for another 15 days.
Borrowing is paused until overdue books are returned.
Picture books and magazines stay in the library.
Please do not write in books. Lost books must be paid for in full.
The reading room is open Tuesday to Sunday, 9:00 to 20:00.
Questions? Ask the librarian on duty.`,
  },
  "zh-CN": {
    left: `城东图书馆借阅须知
每位读者凭本人借阅证，一次可借图书 5 册，借期 30 天。
到期前可以在前台续借 1 次，续借期为 15 天。
图书逾期未还，每册每天收取 0.1 元滞纳金。
请勿在书上涂写、折角。遗失图书须按原价赔偿。
阅览室周二至周日开放，时间为 9:00 至 17:30，周一闭馆。
自习区不设预约，先到先得。
如有疑问，请向值班馆员咨询。`,
    right: `城西图书馆借阅须知
每位读者凭本人借阅证，一次可借图书 8 册，借期 30 天。
到期前可以在前台或小程序续借 2 次，续借期为 15 天。
图书逾期未还，暂停借阅，直到归还为止。
儿童绘本和期刊只限馆内阅读。
请勿在书上涂写、折角。遗失图书须按原价赔偿。
阅览室周二至周日开放，时间为 9:00 至 20:00，周一闭馆。
如有疑问，请向值班馆员咨询。`,
  },
};

const number = (value: number) => value.toLocaleString("en");
const plural = (count: number, one: string, many: string) =>
  `${number(count)} ${count === 1 ? one : many}`;
const lineRange = (first: number, last: number) =>
  first === last ? number(first) : `${number(first)}–${number(last)}`;
const SIDE_LETTERS: Record<Side, string> = { left: "A", right: "B" };

// Used by the page and, for the title and description, by app/layout.tsx.
// Headings in the serif face may only use characters in the font subset; see
// app/globals.css.
export const translations = {
  en: {
    title: "At Hand — Compare Two Texts",
    description:
      "Compare two texts, choose A or B for each difference, and copy the merged result. Your text stays in your browser.",
    siteName: "At Hand",
    toolName: "Compare texts",
    privacy: "Your text is never uploaded",
    languageLabel: "Language",
    dark: "Dark",
    light: "Light",
    text: { left: "Text A", right: "Text B" } as Record<Side, string>,
    placeholder: "Paste text, or drop a file",
    openFile: "Open file",
    openFileLabel: (side: Side) => `Open a file as Text ${SIDE_LETTERS[side]}`,
    copy: "Copy",
    copyLabel: (side: Side) => `Copy Text ${SIDE_LETTERS[side]}`,
    clear: "Clear",
    clearLabel: (side: Side) => `Clear Text ${SIDE_LETTERS[side]}`,
    textCount: (lines: number, characters: number) =>
      `${plural(lines, "line", "lines")}, ${plural(characters, "character", "characters")}`,
    example: "Example",
    swap: "Swap",
    compare: "Compare",
    startOver: "New",
    edit: "Edit",
    settings: "Settings",
    viewLabel: "View",
    read: "Read",
    sideBySide: "Side by side",
    computing: "Comparing…",
    differenceCount: (count: number) => plural(count, "difference", "differences"),
    identical: "No difference",
    identicalDescription: "The texts match.",
    tally: {
      both: (count: number) => `${number(count)} different`,
      left: (count: number) => `${number(count)} only in A`,
      right: (count: number) => `${number(count)} only in B`,
    },
    differences: "Differences",
    sameLine: (line: number) => `Line ${number(line)}`,
    bothLines: (left: number, right: number) =>
      `A line ${number(left)}, B line ${number(right)}`,
    onlyLines: (side: Side, first: number, last: number) =>
      `Only in ${SIDE_LETTERS[side]}, ${first === last ? "line" : "lines"} ${lineRange(first, last)}`,
    chosen: (side: Side) => `${SIDE_LETTERS[side]} chosen`,
    chosenHere: "chosen",
    nothing: "none",
    blankLine: "blank line",
    spaces: "space",
    moreLines: (count: number) => `+${plural(count, "line", "lines")}`,
    previous: "Previous",
    next: "Next",
    progress: (done: number, count: number) => `${number(done)} / ${number(count)} chosen`,
    copyMerged: "Copy merged text",
    chooseRest: (side: Side) => `Rest: ${SIDE_LETTERS[side]}`,
    restChosen: (side: Side) => `Chose ${SIDE_LETTERS[side]} for the rest`,
    showFolded: (count: number) => `${plural(count, "matching line", "matching lines")}`,
    showMore: (count: number) => `Show more (${number(count)} left)`,
    whitespace: "Spaces",
    whitespaceExact: "Compare exactly",
    whitespaceAmount: "Ignore amount",
    whitespaceAll: "Ignore all",
    ignoreCase: "Ignore case",
    wrapLines: "Wrap lines",
    foldUnchanged: "Hide matching lines",
    keepText: "Keep text after reload",
    keepTextFailure: "Couldn’t save the text",
    keepTextFailureDescription: "It is too large, or the browser blocks storage.",
    copyPatch: "Copy patch (A → B)",
    downloadPatch: "Download patch",
    cleared: "Cleared",
    fileOpened: (name: string) => `Opened ${name}`,
    undo: "Undo",
    copied: "Copied",
    copyFailure: "Couldn’t copy",
    clipboardPermission: "The browser blocked the clipboard.",
    fileFailure: "Couldn’t read the file",
    fileNotText: (name: string) => `${name} isn’t a text file`,
    fileTooLarge: (name: string) => `${name} is larger than 5 MB`,
  },
  "zh-CN": {
    title: "手边 · 文本对比",
    description: "对比两份文本，逐处选 A 或 B，复制合并后的文本。文本不会上传。",
    siteName: "手边",
    toolName: "文本对比",
    privacy: "文本不会上传",
    languageLabel: "语言",
    dark: "深色",
    light: "浅色",
    text: { left: "文本 A", right: "文本 B" } as Record<Side, string>,
    placeholder: "粘贴文本，或拖入文件",
    openFile: "打开文件",
    openFileLabel: (side: Side) => `打开文件作为文本 ${SIDE_LETTERS[side]}`,
    copy: "复制",
    copyLabel: (side: Side) => `复制文本 ${SIDE_LETTERS[side]}`,
    clear: "清空",
    clearLabel: (side: Side) => `清空文本 ${SIDE_LETTERS[side]}`,
    textCount: (lines: number, characters: number) => `${lines} 行，${characters} 字`,
    example: "示例",
    swap: "对调",
    compare: "对比",
    startOver: "新建",
    edit: "编辑",
    settings: "设置",
    viewLabel: "视图",
    read: "通读",
    sideBySide: "并排",
    computing: "对比中…",
    differenceCount: (count: number) => `${count} 处差异`,
    identical: "没有差异",
    identicalDescription: "内容相同",
    tally: {
      both: (count: number) => `不同 ${count}`,
      left: (count: number) => `仅 A ${count}`,
      right: (count: number) => `仅 B ${count}`,
    },
    differences: "所有差异",
    sameLine: (line: number) => `第 ${line} 行`,
    bothLines: (left: number, right: number) => `A 第 ${left} 行，B 第 ${right} 行`,
    onlyLines: (side: Side, first: number, last: number) =>
      `仅 ${SIDE_LETTERS[side]}，第 ${lineRange(first, last)} 行`,
    chosen: (side: Side) => `已选 ${SIDE_LETTERS[side]}`,
    chosenHere: "已选",
    nothing: "无",
    blankLine: "空行",
    spaces: "空格",
    moreLines: (count: number) => `另 ${count} 行`,
    previous: "上一处",
    next: "下一处",
    progress: (done: number, count: number) => `已选 ${done} / ${count}`,
    copyMerged: "复制合并文本",
    chooseRest: (side: Side) => `其余用 ${SIDE_LETTERS[side]}`,
    restChosen: (side: Side) => `其余已选 ${SIDE_LETTERS[side]}`,
    showFolded: (count: number) => `${count} 行相同`,
    showMore: (count: number) => `继续显示（剩余 ${count}）`,
    whitespace: "空格",
    whitespaceExact: "精确比较",
    whitespaceAmount: "忽略数量",
    whitespaceAll: "全部忽略",
    ignoreCase: "忽略大小写",
    wrapLines: "自动换行",
    foldUnchanged: "隐藏相同的行",
    keepText: "刷新后保留文本",
    keepTextFailure: "无法保存文本",
    keepTextFailureDescription: "文本太大，或浏览器禁止了存储。",
    copyPatch: "复制 patch（A → B）",
    downloadPatch: "下载 patch",
    cleared: "已清空",
    fileOpened: (name: string) => `已打开 ${name}`,
    undo: "撤销",
    copied: "已复制",
    copyFailure: "复制失败",
    clipboardPermission: "浏览器未允许访问剪贴板。",
    fileFailure: "读取失败",
    fileNotText: (name: string) => `${name} 不是文本文件`,
    fileTooLarge: (name: string) => `${name} 超过 5 MB`,
  },
} satisfies Record<Locale, Record<string, unknown>>;

export type Translation = (typeof translations)[Locale];
