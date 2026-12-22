import type { Locale } from "@/lib/locale";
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

// Used by the page and, for the title and description, by app/layout.tsx.
// Headings in the serif face may only use characters in the font subset; see
// app/globals.css.
export const translations = {
  en: {
    title: "At Hand — Compare Two Texts",
    description:
      "Compare two texts and see every difference as you type. Your text stays in your browser.",
    siteName: "At Hand",
    headline: "Compare texts",
    privacy: "Your text is never uploaded",
    languageLabel: "Language",
    dark: "Dark",
    light: "Light",
    switchToDark: "Use dark theme",
    switchToLight: "Use light theme",
    workspaceLabel: "Texts",
    textA: "Text A",
    textB: "Text B",
    placeholder: "Paste or type text, or drop a file",
    openFile: "Open file",
    openA: "Open file as Text A",
    openB: "Open file as Text B",
    copy: "Copy",
    copyA: "Copy Text A",
    copyB: "Copy Text B",
    clear: "Clear",
    clearA: "Clear Text A",
    clearB: "Clear Text B",
    textCount: (lines: number, characters: number) =>
      `${plural(lines, "line", "lines")}, ${plural(characters, "character", "characters")}`,
    whitespace: "Spaces",
    whitespaceExact: "Exact",
    whitespaceExactTitle: "Every space and tab counts",
    whitespaceAmount: "Ignore amount",
    whitespaceAmountTitle: "One space equals several; trailing spaces don’t count",
    whitespaceAll: "Ignore all",
    whitespaceAllTitle: "Spaces and tabs don’t count",
    ignoreCase: "Ignore case",
    ignoreCaseTitle: "A equals a",
    keepText: "Keep text",
    keepTextTitle: "Both texts stay in this browser after a reload",
    keepTextFailure: "Couldn’t save the text",
    keepTextFailureDescription: "It is too large, or the browser blocks storage.",
    swap: "Swap A and B",
    startOver: "Clear both",
    result: "Result",
    computing: "Comparing…",
    differenceCount: (count: number) => plural(count, "difference", "differences"),
    differenceNavigation: "Go to a difference",
    previous: "Previous",
    next: "Next",
    wrapLines: "Wrap lines",
    foldUnchanged: "Hide matching lines",
    foldUnchangedTitle: "Show only the lines around each difference",
    copyPatch: "Copy patch",
    downloadPatch: "Download patch",
    patchTitle: "A patch that turns Text A into Text B",
    waitingDescription: "Fill in both texts, and the differences appear here.",
    identical: "No difference",
    identicalDescription: "The texts match.",
    showFolded: (count: number) => `Show ${plural(count, "matching line", "matching lines")}`,
    showMore: (count: number) => `Show more (${plural(count, "row", "rows")} left)`,
    cleared: "Cleared",
    fileOpened: (name: string) => `Opened ${name}`,
    undo: "Undo",
    copyFailure: "Couldn’t copy",
    clipboardPermission: "The browser blocked the clipboard.",
    fileFailure: "Couldn’t read the file",
    fileNotText: (name: string) => `${name} isn’t a text file`,
    fileTooLarge: (name: string) => `${name} is larger than 5 MB`,
  },
  "zh-CN": {
    title: "手边 · 文本对比",
    description: "对比两份文本，边改边看差异。文本不会上传。",
    siteName: "手边",
    headline: "文本对比",
    privacy: "文本不会上传",
    languageLabel: "语言",
    dark: "深色",
    light: "浅色",
    switchToDark: "切换到深色",
    switchToLight: "切换到浅色",
    workspaceLabel: "文本",
    textA: "文本 A",
    textB: "文本 B",
    placeholder: "粘贴或输入文本，也可以拖入文件",
    openFile: "打开文件",
    openA: "打开文件到文本 A",
    openB: "打开文件到文本 B",
    copy: "复制",
    copyA: "复制文本 A",
    copyB: "复制文本 B",
    clear: "清空",
    clearA: "清空文本 A",
    clearB: "清空文本 B",
    textCount: (lines: number, characters: number) => `${lines} 行，${characters} 字`,
    whitespace: "空格",
    whitespaceExact: "精确比较",
    whitespaceExactTitle: "每个空格和制表符都参与比较",
    whitespaceAmount: "忽略数量",
    whitespaceAmountTitle: "一个和多个空格视为相同，行尾空格不算",
    whitespaceAll: "全部忽略",
    whitespaceAllTitle: "不比较空格和制表符",
    ignoreCase: "忽略大小写",
    ignoreCaseTitle: "A 和 a 视为相同",
    keepText: "保留文本",
    keepTextTitle: "两份文本保存在这个浏览器里，刷新后还在",
    keepTextFailure: "无法保存文本",
    keepTextFailureDescription: "文本太大，或浏览器禁止了存储。",
    swap: "对调 A 和 B",
    startOver: "全部清空",
    result: "对比",
    computing: "对比中…",
    differenceCount: (count: number) => `${count} 处差异`,
    differenceNavigation: "在差异间跳转",
    previous: "上一处",
    next: "下一处",
    wrapLines: "自动换行",
    foldUnchanged: "隐藏相同的行",
    foldUnchangedTitle: "只显示每处差异附近的几行",
    copyPatch: "复制 patch",
    downloadPatch: "下载 patch",
    patchTitle: "把文本 A 变成文本 B 的 patch",
    waitingDescription: "填入两份文本，差异会显示在这里。",
    identical: "没有差异",
    identicalDescription: "内容相同",
    showFolded: (count: number) => `展开 ${count} 行相同的内容`,
    showMore: (count: number) => `继续显示（剩余 ${count} 行）`,
    cleared: "已清空",
    fileOpened: (name: string) => `已打开 ${name}`,
    undo: "撤销",
    copyFailure: "复制失败",
    clipboardPermission: "浏览器未允许访问剪贴板。",
    fileFailure: "读取失败",
    fileNotText: (name: string) => `${name} 不是文本文件`,
    fileTooLarge: (name: string) => `${name} 超过 5 MB`,
  },
} satisfies Record<Locale, Record<string, unknown>>;

export type Translation = (typeof translations)[Locale];
