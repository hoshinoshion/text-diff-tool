/** The languages that can be highlighted, in the order of the menu. */
export const CODE_LANGUAGE_NAMES = {
  c: "C / C++",
  csharp: "C#",
  css: "CSS",
  dart: "Dart",
  diff: "Diff",
  dockerfile: "Dockerfile",
  go: "Go",
  html: "HTML",
  ini: "INI",
  java: "Java",
  javascript: "JavaScript",
  json: "JSON",
  kotlin: "Kotlin",
  less: "Less",
  lua: "Lua",
  markdown: "Markdown",
  php: "PHP",
  powershell: "PowerShell",
  python: "Python",
  ruby: "Ruby",
  rust: "Rust",
  scss: "SCSS",
  shell: "Shell",
  sql: "SQL",
  swift: "Swift",
  toml: "TOML",
  tsx: "TSX",
  typescript: "TypeScript",
  xml: "XML",
  yaml: "YAML",
} as const;

export type CodeLanguage = keyof typeof CODE_LANGUAGE_NAMES;

/** What the person picked: a language, none, or whatever the texts look like. */
export type CodeLanguageChoice = CodeLanguage | "auto" | "none";

export const CODE_LANGUAGES = Object.keys(CODE_LANGUAGE_NAMES) as CodeLanguage[];

const EXTENSIONS: Record<CodeLanguage, string> = {
  c: "c h cc cpp cxx hpp hh hxx ino",
  csharp: "cs csx",
  css: "css",
  dart: "dart",
  diff: "diff patch",
  dockerfile: "dockerfile",
  go: "go",
  html: "html htm xhtml vue svelte",
  ini: "ini cfg conf properties env editorconfig gitconfig",
  java: "java",
  javascript: "js mjs cjs jsx",
  json: "json jsonc json5 geojson webmanifest ipynb map",
  kotlin: "kt kts",
  less: "less",
  lua: "lua",
  markdown: "md markdown mdx",
  php: "php phtml",
  powershell: "ps1 psm1 psd1",
  python: "py pyw pyi",
  ruby: "rb rake gemspec gemfile rakefile",
  rust: "rs",
  scss: "scss",
  shell: "sh bash zsh ksh bashrc zshrc profile",
  sql: "sql",
  swift: "swift",
  toml: "toml",
  tsx: "tsx",
  typescript: "ts mts cts",
  xml: "xml svg xsl xslt xsd plist csproj",
  yaml: "yaml yml",
};

const LANGUAGE_BY_EXTENSION = new Map(
  CODE_LANGUAGES.flatMap((language) =>
    EXTENSIONS[language].split(" ").map((extension) => [extension, language] as const),
  ),
);

/** The language a file's name stands for, or null if the name doesn't tell. */
export function languageOfFile(name: string): CodeLanguage | null {
  const lowerName = name.toLowerCase();
  if (lowerName.startsWith("dockerfile.") || lowerName.startsWith(".env.")) {
    return lowerName.startsWith(".") ? "ini" : "dockerfile";
  }
  // A name without a dot, such as Dockerfile, counts as a whole.
  const extension = lowerName.slice(lowerName.lastIndexOf(".") + 1);
  return LANGUAGE_BY_EXTENSION.get(extension) ?? null;
}

// The start of a text is enough to judge it, however long it is.
const SAMPLE_CHARACTERS = 60_000;
const SAMPLE_LINES = 250;
const SAMPLE_LINE_LENGTH = 240;
const JSON_PARSE_LIMIT = 60_000;

/** A pattern weighing this much is enough to name the language on its own. */
const CERTAIN = 5;
/** A pattern found on many lines says little more than on a few. */
const MAX_LINES_PER_PATTERN = 3;
/** Text that only quotes some code has less than this. */
const MIN_CODE_LINE_SHARE = 0.12;
const MAX_PROSE_LINE_SHARE = 0.4;

type Pattern = readonly [pattern: RegExp, weight: number];

const JAVASCRIPT: Pattern[] = [
  [/^\s*import\s+(type\s+)?([\w*{][^"'()]*\sfrom\s+)?["'][^"']+["'];?\s*$/, 5],
  [/^\s*\}\s*from\s+["'][^"']+["'];?\s*$/, 5],
  [/\brequire\(["'][^"']+["']\)/, 3],
  [/^\s*export\s+(default\b|\{|\*|declare\s|abstract\s|(async\s+)?(const|let|function|class)\s)/, 5],
  [/^\s*(export\s+)?(const|let|var)\s+([\w$]+|[[{][^=]*[\]}])(\s*:[^=]+)?\s*=(?!=)/, 5],
  [/(^|[^\w.])(async\s+)?function\b\s*\*?\s*[\w$]*\s*\([^)]*\)\s*\{/, 4],
  [/(\)|[\w$])\s*=>\s*(\{|\(|[\w$"'`[])/, 3],
  [/\b(console\.(log|error|warn|info)|document\.(querySelector|getElementById|createElement|addEventListener)|window\.\w+|module\.exports|JSON\.(parse|stringify)|Object\.(keys|assign|entries))\b/, 5],
  [/[!=]==\s/, 2],
  [/\bawait\s+[\w$]/, 1],
  [/^\s*\}\s*(else\s*(if\s*\(.*\)\s*)?|catch\s*(\(\w+\)\s*)?|finally\s*)\{\s*$/, 1],
  [/^\s*(return\b.*|[\w$.]+\(.*\));\s*$/, 1],
];

const TYPESCRIPT_ALONE: Pattern[] = [
  [/^\s*(export\s+)?(declare\s+)?interface\s+\w+(<.*>)?(\s+extends\s+[\w<>, ]+)?\s*\{/, 3],
  [/^\s*(export\s+)?type\s+\w+(<.*>)?\s*=/, 5],
  [/^\s*import\s+type\s/, 5],
  [/^\s*(export\s+)?(const|let|var)\s+[\w$]+\s*:\s*[\w<>[\]{}|&. ]+=/, 5],
  [/^\s*(readonly\s+)?[\w$]+\??:\s*(string|number|boolean|unknown|any)(\[\])?(\s*\|.*)?[;,]\s*$/, 3],
];

/** Tells TypeScript from JavaScript, but also fits other languages. */
const TYPESCRIPT_ONLY: Pattern[] = [
  ...TYPESCRIPT_ALONE,
  [/[(,]\s*[\w$]+\??\s*:\s*(string|number|boolean|unknown|any|void|[A-Z]\w*)(\[\]|<[^>]*>)?\s*([,)=|]|$)/, 3],
  [/\}\s*:\s*(\{|[A-Z]\w*)/, 3],
  [/\)\s*:\s*(string|number|boolean|void|any|unknown|Promise<.*>|[A-Z]\w*(\[\])?)\s*(\{|=>)/, 4],
  [/\bas\s+(const|string|number|unknown|any)\b/, 3],
];

const JSX = /^\s*(return\s*\(?\s*)?<([A-Za-z][\w.]*)(\s[^<]*)?(\/?>|$)|<\/[A-Za-z][\w.]*>\s*\)?[;,]?\s*$/;

const C_FAMILY_BLOCK: Pattern = [/[;{}]\s*$/, 0.3];

const PATTERNS = {
  javascript: [...JAVASCRIPT, ...TYPESCRIPT_ALONE],
  python: [
    [/^\s*from\s+[\w.]+\s+import\s+[\w*(]/, 5],
    [/^\s*import\s+[a-z_][\w.]*(\s+as\s+\w+)?(\s*,\s*[a-z_][\w.]*)*\s*$/, 2],
    [/^\s*(async\s+)?def\s+\w+\s*\(.*(\)\s*(->\s*.+)?:\s*(#.*)?|[(,])$/, 5],
    [/^\s*class\s+\w+(\([\w., =[\]]*\))?:\s*$/, 5],
    [/^\s*(if|elif|for|while|with|except|try|else|finally)\b[^{};]*:\s*(#.*)?$/, 2],
    [/^\s*@\w+(\.\w+)*(\(.*\))?\s*$/, 1],
    [/\b(self\.\w+|__\w+__|None|True|False|elif|lambda\s[\w, ]*:)(?!\w)/, 2],
    [/^\s*print\(.*\)\s*$/, 3],
    [/^\s*(for\s+[\w, ]+\s+in\s+.+|return\b[^;{]*|raise\s+\w+\(.*\)|[a-z_]\w*\s*=\s*[^;{]+[^;{,\s])$/, 0.7],
  ],
  java: [
    [/^\s*package\s+[a-z][\w.]*;\s*$/, 5],
    [/^\s*import\s+(static\s+)?(java|javax|org|com|io|net|android|jakarta|lombok|cn)\.[\w.*]+;\s*$/, 5],
    [/\bpublic\s+static\s+void\s+main\s*\(\s*String/, 5],
    [/\bSystem\.(out|err)\.print/, 5],
    [/^\s*(public|private|protected)\s+((static|final|abstract|synchronized)\s+)*(class|interface|enum|record)\s+\w+/, 3],
    [/^\s*(public|private|protected)\s+((static|final|abstract|synchronized)\s+)*[\w<>[\], ?.]+\s+\w+\s*(\(.*|[;=].*)$/, 3],
    [/^\s*@(Override|Autowired|Test|Service|Component|Entity|Data|RestController|Deprecated)\b/, 4],
    [/\b(String|List|Map|Integer|ArrayList|HashMap)(<[\w<>, ?]*>)?\s+\w+\s*[=;,)]/, 2],
    [/\bthrows\s+\w+/, 2],
    [/\bfinal\s+[\w<>[\]]+\s+\w+/, 1],
    C_FAMILY_BLOCK,
  ],
  kotlin: [
    [/^\s*((public|private|internal|protected|override|open|suspend|inline|operator|abstract)\s+)*fun\s+(<.*>\s*)?[\w.<>?]*\s*\(/, 5],
    [/^\s*((private|internal|override|const|lateinit|protected)\s+)*va[lr]\s+\w+(\s*:\s*[\w<>?, .]+)?\s*(=|by\b|$)/, 3],
    [/^\s*(data|sealed|enum|open|inner|abstract)\s+class\s+\w+/, 3],
    [/^\s*(package|import)\s+[a-z][\w.]*[\w*]\s*$/, 1.5],
    [/\bwhen\s*(\(.*\))?\s*\{/, 3],
    [/^\s*(companion\s+)?object\b.*\{\s*$/, 3],
    [/\b(println\(|listOf\(|mutableListOf\(|mapOf\(|\?\.let\s*\{|\?:)/, 2],
  ],
  c: [
    [/^\s*#\s*include\s*[<"][\w./+-]+[>"]/, 5],
    [/^\s*#\s*(define\s+\w+|ifn?def\s+\w+|pragma\s+\w+|endif\b)/, 4],
    [/^\s*(int|void)\s+main\s*\(/, 4],
    [/\bstd::\w+/, 4],
    [/^\s*using\s+namespace\s+\w+(::\w+)*;/, 4],
    [/^\s*template\s*<.*>/, 4],
    [/^\s*typedef\s+.+/, 4],
    [/\b(printf|scanf|malloc|free|sizeof|memcpy|strlen)\s*\(/, 3],
    [/^\s*((static|const|extern|inline|unsigned|signed|struct)\s+)*(int|char|void|float|double|long|short|bool|size_t|u?int\d+_t|auto|struct\s+\w+)\s*[*&]*\s+[*&]*\w+\s*(\[.*\])?\s*(=.*|\(.*|;.*|,.*)$/, 2],
    [/^\s*(public|private|protected):\s*$/, 3],
    [/\w->\w+/, 1.5],
    C_FAMILY_BLOCK,
  ],
  csharp: [
    [/^\s*using\s+(static\s+)?[A-Z][\w.]*;\s*$/, 5],
    [/^\s*namespace\s+[A-Z][\w.]*\s*[;{]?\s*$/, 4],
    [/\bConsole\.(Write|Read)/, 5],
    [/\{\s*get;\s*((private|protected|internal)\s+)?(set|init)?;?/, 5],
    [/^\s*(public|private|protected|internal)\s+((static|async|override|virtual|sealed|readonly|partial|abstract)\s+)*[\w<>[\]?., ]+\s+[A-Z]\w*\s*(\(.*|\{.*|$)/, 3],
    [/^\s*(var|string|decimal|bool)\s+\w+\s*=\s*.*;\s*$/, 2],
    [/^\s*foreach\s*\(\s*\w+\s+\w+\s+in\b/, 5],
    [/^\s*\[\w+(\(.*\))?\]\s*$/, 1],
    C_FAMILY_BLOCK,
  ],
  go: [
    [/^package\s+[a-z]\w*\s*$/, 4],
    [/^(?!.*(->|\w\s*:\s*\w))\s*func\s+(\(\w*\s*\*?\w+(\[.*\])?\)\s*)?\w+(\[.*\])?\(.*(\{|[(,])\s*$/, 5],
    [/^\s*import\s+(\(|"[\w./-]+")\s*$/, 3],
    [/^\s*[\w, ]+:=\s*\S/, 3],
    [/^\s*if\s+err\s*!=\s*nil\s*\{/, 5],
    [/^\s*type\s+\w+\s+(struct|interface|func)\b/, 5],
    [/\b(fmt|errors|strings|http|context)\.[A-Z]\w+/, 3],
    [/\b(defer|go)\s+\w+[\w.]*\(/, 2],
  ],
  rust: [
    [/^\s*(pub(\(\w+\))?\s+)?(async\s+)?(unsafe\s+)?fn\s+\w+\s*(<.*>)?\s*\(/, 5],
    [/^\s*let\s+mut\s+\w+/, 5],
    [/^\s*(pub\s+)?use\s+(\w+::)+[\w{*]/, 5],
    [/^\s*impl(<.*>)?\s+[\w:<>', ]+(\s+for\s+[\w<>:', ]+)?\s*\{/, 5],
    [/^\s*#!?\[\w+(\(.*\))?\]\s*$/, 4],
    [/\b(println|format|vec|panic|assert_eq|write)!\s*[([]/, 4],
    [/^\s*(pub\s+)?(struct|enum|trait|mod)\s+\w+/, 2],
    [/^\s*let\s+\w+(\s*:\s*[\w<>&' ,[\]]+)?\s*=.*;\s*$/, 1],
    [/&(mut|str|self|'\w+)\b|\w::<|\)\s*->\s*(Result|Option|Self|impl)\b/, 3],
    [/^\s*match\s+.+\{\s*$/, 2],
  ],
  swift: [
    [/^\s*import\s+(UIKit|SwiftUI|Foundation|Combine|AppKit)\s*$/, 5],
    [/^\s*((public|private|internal|fileprivate|open|static|override|mutating|@\w+)\s+)*func\s+\w+\s*(<.*>)?\s*\(.*(\{|\()\s*$/, 5],
    [/^\s*(guard|if)\s+(let|var)\s+\w+/, 5],
    [/^\s*(@\w+\s+)*((private|public|static|weak|lazy)\s+)*(let|var)\s+\w+\s*:\s*[A-Z[][\w<>[\]:?., ]*(\s*=.*|\s*\{.*)?$/, 3],
    [/^\s*(let|var)\s+\w+\s*=\s*[^;]+$/, 1.5],
    [/^\s*(public\s+)?(struct|class|extension|protocol|enum)\s+\w+\s*(:\s*[\w, ]+)?\s*\{\s*$/, 1.5],
    [/^\s*@(State|Published|main|objc|IBOutlet|Binding|ObservedObject)\b/, 5],
  ],
  dart: [
    [/^\s*import\s+'(package|dart):[^']+'.*;\s*$/, 6],
    [/^\s*(void|Future<.*>)\s+main\s*\(.*\)\s*(async\s*)?(\{|=>)/, 3],
    [/\b(Widget\s+build\(|BuildContext\s+\w+|extends\s+(StatelessWidget|StatefulWidget|State<))/, 5],
    [/^\s*(late\s+)?final\s+[\w<>?, ]*\w+(\s*=.*)?;\s*$/, 1],
    C_FAMILY_BLOCK,
  ],
  php: [
    [/<\?(php\b|=)/, 8],
    [/^\s*\$\w+(\[.*\])?\s*\.?=\s*[^;]+;\s*$/, 4],
    [/\$this->\w+/, 5],
    [/^\s*((public|private|protected|static|abstract|final)\s+)*function\s+\w+\s*\([^)]*\$\w+/, 5],
    [/^\s*use\s+[A-Z]\w*(\\\w+)+(\s+as\s+\w+)?;/, 5],
    [/^\s*echo\s+.+;\s*$/, 2],
    [/\$\w+->\w+/, 3],
  ],
  ruby: [
    [/^\s*require(_relative)?\s+['"][^'"]+['"]\s*$/, 5],
    [/^\s*def\s+(self\.)?\w+[?!]?\s*(\([^)]*\))?\s*$/, 4],
    [/^\s*end\s*$/, 1.2],
    [/\bdo\s*\|[\w, ]+\|\s*$/, 5],
    [/^\s*(attr_(accessor|reader|writer)|has_many|belongs_to|validates|puts|include)\s+[:'"A-Z]/, 4],
    [/^\s*(class|module)\s+[A-Z][\w:]*(\s*<\s*[A-Z][\w:]*)?\s*$/, 3],
    [/^\s*(unless|elsif)\s+\S/, 2],
    [/^\s*@\w+\s*(\|\|)?=\s*\S/, 2],
  ],
  lua: [
    [/^\s*(local\s+)?function\s+[\w.:]*\s*\([^)]*\)\s*$/, 4],
    [/^\s*local\s+\w+(\s*,\s*\w+)*\s+=\s.*$/, 5],
    [/^\s*(if|elseif)\s+.+\s+then\s*$/, 2],
    [/^\s*for\s+.+\s+do\s*$/, 1.5],
    [/^\s*end[,)]?\s*$/, 1],
    [/\b(ipairs|pairs)\(|\s~=\s/, 3],
  ],
  sql: [
    [/^\s*(SELECT\s+(?!.*[.!?]\s*$).+|INSERT\s+INTO\s+\S+.*|DELETE\s+FROM\s+\S+.*|UPDATE\s+\S+\s+SET\b.*|MERGE\s+INTO\s+.*)$/, 5],
    [/^\s*(select\s+.+\sfrom\s+\S+(\s+(where|join|left|order|group|limit)\b.*)?;?|insert\s+into\s+\S+\s*\(.*|delete\s+from\s+\S+\s+where\b.*|update\s+\S+\s+set\s+\S+\s*=.*)$/, 3],
    [/^\s*(create|alter|drop)\s+(or\s+replace\s+)?((unique|temporary|temp)\s+)?(table|index|view|database|function|procedure)\s+[\w`"[.]+/i, 5],
    [/^\s*select\s+[\w.*, ()]+\sfrom\s+[\w.]+\s.*\bwhere\s+[\w.]+\s*([=<>!]|in\b|like\b|is\b)/, 5],
    [/^\s*SELECT\s*$/i, 3],
    [/^\s*(FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|((LEFT|RIGHT|INNER|OUTER|FULL|CROSS)\s+)*JOIN)\s+\S/, 2],
    [/^\s*(from|where|group by|order by|having|((left|right|inner)\s+)?join)\s+[\w.`"]+(\s+(as\s+)?\w+)?(\s*([=<>,].*|on\s.*))?;?\s*$/, 1],
    [/\b(varchar|int|integer|bigint|text|timestamp|decimal|datetime)\b(\(\d+(,\s*\d+)?\))?\s*(unsigned\s+)?(not\s+null|null|default|primary|auto_increment|,|$)/i, 2],
  ],
  shell: [
    [/^\s*(if|elif|while)\s+(\[\[?|test|!|command)\s.*(;\s*(then|do))?\s*$/, 4],
    [/^\s*(then|fi|esac|done)\s*(\|.*|<.*|>.*|;.*)?$/, 3],
    [/^\s*(function\s+)?[\w-]+\s*\(\)\s*\{\s*$/, 3],
    [/^\s*(export|readonly|local|declare)\s+(-\w+\s+)?\w+=/, 4],
    [/^\s*[A-Za-z_]\w*=(\$\(|"?\$\{?\w|`)/, 4],
    [/\$\{\w+[:#%/}]|"\$(\w+|@)"|\s\$\d\b/, 2],
    [/^\s*(\$\s+)?(sudo|apt(-get)?|brew|npm|pnpm|yarn|npx|pip3?|git|docker|kubectl|curl|wget|chmod|mkdir|rm|cp|mv|tar|grep|sed|awk|systemctl|ssh|scp)\s+(-{1,2}\w|(install|run|add|clone|commit|push|pull|checkout|build|get|apply|exec|start|restart|status|update)\b(?!\s+(the|a|your|and|to)\b))/, 3],
    [/^\s*(echo\s+["'$]|set\s+-[a-z]+|cd\s+["$./~]\S*\s*$|source\s+\S+\s*$)/, 3],
    [/\s(\|\s*(grep|awk|sed|xargs|sort|head|tail|wc|tee)\b|2>&1|>\s*\/dev\/null)/, 4],
  ],
  powershell: [
    [/^\s*(\$\w+\s*=\s*)?(Get|Set|New|Remove|Add|Import|Export|Write|Start|Stop|Invoke|Test|Select|Where|ForEach|Out|Install|Copy|Move|ConvertTo|ConvertFrom)-[A-Z]\w+/, 4],
    [/^\s*\$[\w:]+\s*=\s*[^;]+$/, 1.5],
    [/^\s*param\s*\(\s*$/i, 3],
    [/^\s*function\s+[A-Z]\w+-\w+/i, 5],
    [/\s-(eq|ne|gt|lt|like|match|notlike|contains)\s/, 2],
    [/\|\s*(Where|ForEach|Select|Sort|Out|Format|Export)-(Object|File|Null|Table|Csv)\b/, 4],
  ],
  css: [
    [/^\s*[.#][a-zA-Z][\w-]*[^;=()]*\{\s*$/, 3],
    [/^\s*\$[\w-]+\s*:\s*[^;]+;\s*$/, 5],
    [/^\s*(--)?[a-z-]+\s*:(?!\s*(string|number|boolean|any|unknown|void)\b)\s*[^;{}=>]+;\s*$/, 2],
    [/^\s*([.#]?[a-zA-Z][\w-]*|[.#*:[&@>][\w\s.#:[\]="'(),>+~*&@-]*)[\w\s.#:[\]="'(),>+~*-]*\{\s*$/, 0.8],
    [/^\s*@(media|import|font-face|keyframes|supports|layer|charset)\b/, 4],
    [/^\s*(:root|html|body|a|ul|div|\*)\s*(,\s*[\w*:]+\s*)*\{/, 3],
    [/^\s*[.#:]?[\w\s.#:>,-]+\{\s*(--)?[a-z-]+\s*:\s*[^{};]+;?.*\}\s*$/, 5],
    [/:\s*[^;]*(\d(px|rem|em|vh|vw|%)|#[0-9a-f]{3,8}\b|var\(--)[^;]*;/i, 2],
  ],
  html: [
    [/^\s*<!doctype\s+html/i, 9],
    [/^\s*<\/?(html|head|body|div|span|p|a(?=\s+(href|class|id)=|>)|ul|ol|li|table|tr|td|th|form|input|button|img|script|style|link|meta|section|nav|header|footer|main|h[1-6]|br|label|template|title|select|option)\b[^>]*(>|$)/i, 3],
  ],
  xml: [
    [/^\s*<\?xml\s/, 9],
    [/^\s*<!DOCTYPE\s+(?!html)/i, 5],
    [/^\s*<\/?[A-Za-z][\w.:-]*(\s+[\w.:-]+\s*=\s*("[^"]*"|'[^']*'))*\s*\/?>/, 1.8],
    [/^\s*<([\w.:-]+)(\s[^>]*)?>[^<]*<\/\1>\s*$/, 1],
    [/\sxmlns(:\w+)?=/, 5],
  ],
  dockerfile: [
    [/^\s*FROM\s+[\w./:-]+(@\S+)?(\s+AS\s+\w+)?\s*$/i, 3],
    [/^\s*(RUN|CMD|ENTRYPOINT|COPY|ADD|WORKDIR|EXPOSE|ENV|ARG|VOLUME|HEALTHCHECK)\s+\S/, 2],
  ],
} satisfies Partial<Record<CodeLanguage, readonly Pattern[]>>;

const SECTION_LINE = /^\s*\[{1,2}[^[\]]+\]{1,2}\s*$/;

type Scored = { language: CodeLanguage; score: number };

const COMMENT_LINE = /^\s*(\/\/|\/?\*(?![\w:.]*\s*\{)|<!--|--\s|;|#(?!\s*(include|define|if|ifdef|ifndef|endif|pragma)\b|!?\[|[\w-]+[^{]*\{))/;
const CODE_LINE_END = /[;{}()[\],:=<>\\]\s*$/;
const CODE_CHARACTER = /[=<>{};$]/;
const MIN_PROSE_WORDS = 6;

/** A sentence, going by its words or by its Chinese punctuation. */
function isProse(line: string) {
  if (CODE_LINE_END.test(line)) return false;
  if (/[。，！？；]/.test(line)) return true;
  return !CODE_CHARACTER.test(line) && line.trim().split(/\s+/).length >= MIN_PROSE_WORDS;
}

function countMatches(lines: string[], pattern: RegExp) {
  let count = 0;
  for (const line of lines) if (pattern.test(line)) count += 1;
  return count;
}

function sampleLines(text: string) {
  const lines: string[] = [];
  for (const line of text.slice(0, SAMPLE_CHARACTERS).split(/\r\n?|\n/)) {
    if (line.trim() === "") continue;
    lines.push(line.slice(0, SAMPLE_LINE_LENGTH));
    if (lines.length === SAMPLE_LINES) break;
  }
  return lines;
}

function scorePatterns(lines: string[], patterns: readonly Pattern[]) {
  let score = 0;
  const matched = new Set<number>();
  for (const [pattern, weight] of patterns) {
    let count = 0;
    for (let index = 0; index < lines.length; index += 1) {
      if (!pattern.test(lines[index])) continue;
      count += 1;
      matched.add(index);
    }
    score += weight * Math.min(count, MAX_LINES_PER_PATTERN);
  }
  return { score, share: matched.size / Math.max(lines.length, 1) };
}

function isJson(text: string, lines: string[]) {
  const trimmed = text.trim();
  // A part of an object, copied without its braces.
  if (/^"[^"]+"\s*:/.test(trimmed)) {
    return lines.every((line) => /^\s*("[^"]*"(\s*:.*)?|[\d.]+|[\]}[{]+),?\s*$/.test(line));
  }
  if (!/^(\{\s*("|\}$)|\[\s*[[{"\]\d-])/.test(trimmed)) return false;
  if (trimmed.length <= JSON_PARSE_LIMIT) {
    try {
      JSON.parse(trimmed);
      // [1] parses too, but may as well be a footnote.
      return /["{]/.test(trimmed);
    } catch {
      // Unfinished JSON still counts if it looks like it.
    }
  }
  const keys = countMatches(lines, /^\s*[[{,\s]*"(\\.|[^"\\])*"\s*:/);
  return keys > 0 && keys >= lines.length * 0.3;
}

/** Many lists of labels could be YAML, so it takes both values and nesting. */
function isYaml(lines: string[]) {
  const key = /^\s*(-\s+)*("[^"]+"|'[^']+'|[\w./$-]+):(\s+\S.*)?$/;
  const item = /^\s*-\s+\S/;
  let keys = 0;
  let others = 0;
  let nested = 0;
  let values = 0;
  let keyIndent = -1;
  for (const line of lines) {
    if (/^(---|\.\.\.)\s*$/.test(line)) continue;
    if (/[;{]\s*$/.test(line)) return false;
    const indent = line.search(/\S/);
    const isKey = key.test(line);
    if (keyIndent >= 0 && (indent > keyIndent ? isKey || item.test(line) : item.test(line))) {
      nested += 1;
    }
    if (isKey && /:\s+[^\s|>&!]/.test(line)) values += 1;
    if (isKey) keys += 1;
    else if (!item.test(line) && indent === 0) others += 1;
    keyIndent = isKey && /:\s*([|>&!][\w+-]*\s*)?$/.test(line) ? indent : -1;
  }
  return keys >= 2 && values > 0 && nested > 0 && others <= lines.length * 0.05;
}

function detectSettings(lines: string[]): CodeLanguage | null {
  const sections = countMatches(lines, SECTION_LINE);
  const pairs = countMatches(lines, /^\s*[\w.:/"-]+\s*=\s*.*$/);
  if (pairs === 0) return null;
  const typed = countMatches(
    lines,
    /^\s*[\w."-]+\s*=\s*("|'|\[|\{|true\b|false\b|[-+]?\d[\d_.]*\s*(#.*)?$)/,
  );
  // Values may go on over several lines.
  const items = countMatches(lines, /^\s*(["'].*["'],?|[\]}],?)\s*$/);
  if (sections > 0 && sections + typed + items >= lines.length * 0.6 && typed > pairs * 0.8) {
    return "toml";
  }
  if (typed >= 2 && typed >= lines.length * 0.8 && /=\s*["[]/.test(lines.join("\n"))) {
    return lines.some((line) => /^[\w-]+=/.test(line)) ? "ini" : "toml";
  }
  if (countMatches(lines, /[;{}]\s*$/) > 0) return null;
  // An indented line continues the value above it.
  const continued = countMatches(lines, /^\s+[^\s=]+(\s+[^=]*)?$/);
  if (sections > 0 && sections + pairs + continued >= lines.length * 0.7) return "ini";
  const plainPairs = countMatches(lines, /^(export\s+)?[A-Za-z_][\w.-]*=\S*/);
  return plainPairs >= 2 && plainPairs >= lines.length * 0.8 ? "ini" : null;
}

function isMarkdown(lines: string[]) {
  if (lines.some((line) => /^\s*(```|~~~)[\w-]*\s*$/.test(line))) return true;
  const kinds = [
    /^#{1,6}\s+\S/,
    /\[[^\]]+\]\([^)\s]+\)/,
    /(\*\*|__)[^\s*_][^*_]*\1/,
    /`[^`]+`/,
    /^\s*\|.*\|\s*$/,
    /^\s*[-*+]\s+(\[[ x]\]\s)?\S/,
    /^>\s+\S/,
  ];
  return kinds.filter((kind) => lines.some((line) => kind.test(line))).length >= 2;
}

function refineScript(text: string, lines: string[]): CodeLanguage {
  const typed = scorePatterns(lines, TYPESCRIPT_ONLY).score >= 3;
  if (!typed) return "javascript";
  // The tags may come long after the types.
  const allLines = text.slice(0, SAMPLE_CHARACTERS).split("\n");
  return countMatches(allLines, JSX) >= 2 ? "tsx" : "typescript";
}

function refineStyle(lines: string[]): CodeLanguage {
  if (lines.some((line) => /^\s*(\$[\w-]+\s*:|@(mixin|include|extend|use|function|if|each)\b)/.test(line))) {
    return "scss";
  }
  if (lines.some((line) => /^\s*(@[\w-]+\s*:\s*[^{]|\.[\w-]+\(.*\);)/.test(line))) return "less";
  return "css";
}

function detectByFirstLine(line: string): CodeLanguage | null {
  // Pages and drawings may hold more CSS or JavaScript than tags.
  if (/^\s*<(!doctype\s+html|html|script|style|template)\b/i.test(line)) return "html";
  if (/^\s*<(\?xml|svg)\b/i.test(line)) return "xml";
  if (/^\s*<\?php\b/.test(line)) return "php";
  if (!line.startsWith("#!")) return null;
  if (/python/.test(line)) return "python";
  if (/\b(node|bun)\b/.test(line)) return "javascript";
  if (/ruby/.test(line)) return "ruby";
  if (/php/.test(line)) return "php";
  if (/lua/.test(line)) return "lua";
  if (/pwsh/.test(line)) return "powershell";
  return /sh\b/.test(line) ? "shell" : null;
}

/**
 * Names the language a text is written in, or null for ordinary text. Coloring
 * a letter as code is worse than leaving code plain, so doubt means null.
 */
export function detectLanguage(text: string): CodeLanguage | null {
  const lines = sampleLines(text);
  if (lines.length === 0) return null;
  const byFirstLine = detectByFirstLine(lines[0]);
  if (byFirstLine) return byFirstLine;
  if (isJson(text, lines)) return "json";
  const fenced = lines.some((line) => /^```/.test(line));
  if (!fenced && lines.some((line) => /^(diff --git a\/|@@ -\d+(,\d+)? \+\d+(,\d+)? @@)/.test(line))) {
    return "diff";
  }

  const code = lines.filter((line) => !COMMENT_LINE.test(line));
  if (fenced) return "markdown";
  if (code.length > 0 && SECTION_LINE.test(code[0])) {
    const settings = detectSettings(code);
    if (settings) return settings;
  }
  const prose = code.filter(isProse);
  const mostlyProse = prose.length > code.length * MAX_PROSE_LINE_SHARE;

  let best: Scored | null = null;
  for (const [language, patterns] of Object.entries(PATTERNS)) {
    const { score, share } = scorePatterns(code, patterns);
    if (score < CERTAIN || share < MIN_CODE_LINE_SHARE) continue;
    // Tags and SQL may well surround sentences.
    const holdsProse = ["html", "xml", "php", "sql"].includes(language);
    if (mostlyProse && !holdsProse) continue;
    if (!best || score > best.score) best = { language: language as CodeLanguage, score };
  }

  if (best?.language === "javascript") return refineScript(text, code);
  if (best?.language === "css") return refineStyle(code);
  if (best && best.score >= CERTAIN * 1.5) return best.language;
  if (isYaml(code)) return "yaml";
  return detectSettings(code) ?? best?.language ?? (isMarkdown(lines) ? "markdown" : null);
}

/** Whether a text has anything in it that is typical of a language. */
function resembles(text: string, language: CodeLanguage) {
  const lines = sampleLines(text).filter((line) => !COMMENT_LINE.test(line));
  if (language === "json") return countMatches(lines, /"\s*:|^\s*[[\]{}],?\s*$/) > 0;
  const family =
    language === "typescript" || language === "tsx"
      ? [...JAVASCRIPT, ...TYPESCRIPT_ONLY]
      : language === "scss" || language === "less"
        ? PATTERNS.css
        : language in PATTERNS
          ? PATTERNS[language as keyof typeof PATTERNS]
          : [];
  return scorePatterns(lines, family).score >= 1;
}

export type SideLanguages = { left: CodeLanguage | null; right: CodeLanguage | null };

/**
 * Judges both texts, each by the name of its file if it has a telling one.
 * A text too short to tell goes with the other one if they are alike.
 */
export function detectLanguages(
  texts: { left: string; right: string },
  files: SideLanguages,
): SideLanguages {
  const left = files.left ?? detectLanguage(texts.left);
  const right = files.right ?? detectLanguage(texts.right);
  if (left && !right && resembles(texts.right, left)) return { left, right: left };
  if (right && !left && resembles(texts.left, right)) return { left: right, right };
  return { left, right };
}
