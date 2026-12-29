export type CodeTokenKind =
  | "accent"
  | "comment"
  | "removed"
  | "string"
  | "value";

/**
 * How a language is colored. Regular expression sources can't have groups, and
 * must stay linear on any text, as members write the code: a pattern that can
 * run to the end of the line and then fail stops at its own opening character
 * (`\\[[^[\\]]*\\]`), makes the end optional or starts at a word's start.
 */
export interface CodeGrammar {
  /** Other names and file extensions, in lowercase. */
  aliases?: string;
  /** Matches keywords in any case. */
  ignoreCase?: boolean;
  /** Space separated. */
  keywords?: string;
  label: string;
  /** Characters that open and close a string on one line. Defaults to `"'`. */
  quotes?: string;
  /** Patterns tried before words, in order. `^` is the start of a line. */
  rules?: [source: string, kind: CodeTokenKind][];
  /** Comments and strings that can go on over several lines. */
  spans?: [open: string, close: string, kind: "comment" | "string"][];
  /** What counts as one word, or `false` to leave words alone. */
  word?: false | string;
}

const SLASHES: [string, CodeTokenKind] = ["\\/\\/.*", "comment"];
const HASH: [string, CodeTokenKind] = ["#.*", "comment"];
const ANNOTATION: [string, CodeTokenKind] = ["@[A-Za-z][\\w.]*", "accent"];
const SLASH_BLOCK: [string, string, "comment"] = ["/*", "*/", "comment"];
const TRIPLE_QUOTES: [string, string, "string"] = ['"""', '"""', "string"];
const TRIPLE_APOSTROPHES: [string, string, "string"] = ["'''", "'''", "string"];
const BACKTICKS: [string, string, "string"] = ["`", "`", "string"];

const JAVASCRIPT =
  "as async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield";

const javascript: Omit<CodeGrammar, "label"> = {
  keywords: JAVASCRIPT,
  rules: [SLASHES],
  spans: [SLASH_BLOCK, BACKTICKS],
};

const typescript: Omit<CodeGrammar, "label"> = {
  ...javascript,
  keywords: `${JAVASCRIPT} abstract declare enum implements interface keyof namespace private protected public readonly satisfies type`,
};

const shell: Omit<CodeGrammar, "label"> = {
  quotes: "\"'`",
  rules: [["^\\s*(?:\\$\\s+)?[\\w./~-]+", "accent"], HASH],
  // A `#` inside a word, as in an address, doesn't start a comment.
  word: "[^\\s\"'`#;|&()<>=][^\\s\"'`;|&()<>=]*",
};

const markup: Omit<CodeGrammar, "label"> = {
  quotes: "",
  rules: [
    ["<[/!?]?[A-Za-z][\\w:.-]*", "accent"],
    ["(?<![\\w:@.#-])[\\w:@.#-]+(?==[\"'{])", "value"],
    ["=\"[^\"]*\"?|='[^']*'?", "string"],
  ],
  spans: [["<!--", "-->", "comment"]],
  word: false,
};

const CSS_URL: [string, CodeTokenKind] = ["url\\([^)]*\\)?", "string"];
const CSS_RULES: [string, CodeTokenKind][] = [
  ["@[\\w-]+", "accent"],
  ["#[\\da-fA-F]{3,8}\\b", "value"],
  ["-?\\.?\\d[\\w.%]*", "value"],
  ["[$-]{0,2}[\\w-]+(?=\\s*:\\s)", "accent"],
];

const css: Omit<CodeGrammar, "label"> = {
  rules: [CSS_URL, ...CSS_RULES],
  spans: [SLASH_BLOCK],
  word: "[\\w-]+",
};

const SETTINGS_RULES: [string, CodeTokenKind][] = [
  ["^\\s*\\[[^\\]]*\\]+", "accent"],
  ['^\\s*[\\w."-]+(?=\\s*=)', "accent"],
  HASH,
];

const settings: Omit<CodeGrammar, "label"> = {
  rules: SETTINGS_RULES,
  word: "[^\\s\"'#,[\\]{}=][^\\s,\\]}]*",
};

/** Every language with colors, by the name a code block stores. */
export const CODE_GRAMMARS: Readonly<Record<string, CodeGrammar>> = {
  bash: { ...shell, label: "Bash" },
  c: {
    aliases: "h",
    keywords:
      "auto bool break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while",
    label: "C",
    rules: [SLASHES, ["^\\s*#\\s*\\w+", "accent"]],
    spans: [SLASH_BLOCK],
  },
  cpp: {
    aliases: "c++ cc cxx hh hpp hxx",
    keywords:
      "auto bool break case catch char class const constexpr continue default delete do double else enum explicit extern final float for friend if inline int long mutable namespace new noexcept nullptr operator override private protected public return short signed sizeof static struct switch template this throw try typedef typename union unsigned using virtual void volatile while",
    label: "C++",
    rules: [SLASHES, ["^\\s*#\\s*\\w+", "accent"]],
    spans: [SLASH_BLOCK],
  },
  csharp: {
    aliases: "c# cs",
    keywords:
      "abstract as async await base bool break case catch char class const continue decimal default delegate do double else enum event finally float for foreach get if in int interface internal is lock long namespace new object out override params private protected public readonly record ref return sealed set static string struct switch this throw try typeof using var virtual void while yield",
    label: "C#",
    rules: [SLASHES, ["^\\s*#\\s*\\w+", "accent"]],
    spans: [SLASH_BLOCK, TRIPLE_QUOTES],
  },
  css: { ...css, label: "CSS" },
  dart: {
    keywords:
      "abstract as async await break case catch class const continue default do else enum export extends extension factory final finally for if implements import in is late library mixin new on part required rethrow return static super switch this throw try typedef var void while with yield",
    label: "Dart",
    rules: [SLASHES, ANNOTATION],
    spans: [SLASH_BLOCK, TRIPLE_APOSTROPHES, TRIPLE_QUOTES],
  },
  diff: {
    aliases: "patch",
    label: "Diff",
    quotes: "",
    rules: [
      ["^(?:diff |index |\\+\\+\\+ |--- ).*", "comment"],
      ["^@@.*", "accent"],
      ["^\\+.*", "string"],
      ["^-.*", "removed"],
    ],
    word: false,
  },
  dockerfile: {
    aliases: "containerfile docker",
    label: "Dockerfile",
    ignoreCase: true,
    rules: [
      [
        "^\\s*(?:add|arg|cmd|copy|entrypoint|env|expose|from|healthcheck|label|onbuild|run|shell|stopsignal|user|volume|workdir)(?=\\s)",
        "accent",
      ],
      ["^\\s*#.*", "comment"],
    ],
    word: "[^\\s\"'=,[\\]]+",
  },
  go: {
    aliases: "golang",
    keywords:
      "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var",
    label: "Go",
    rules: [SLASHES],
    spans: [SLASH_BLOCK, BACKTICKS],
  },
  graphql: {
    aliases: "gql",
    keywords:
      "directive enum extend fragment implements input interface mutation on query scalar schema subscription type union",
    label: "GraphQL",
    rules: [HASH, ANNOTATION],
    spans: [TRIPLE_QUOTES],
  },
  html: { ...markup, aliases: "htm svelte vue xhtml", label: "HTML" },
  ini: {
    ...settings,
    aliases: "cfg conf dotenv env properties",
    label: "INI",
    rules: [["^\\s*;.*", "comment"], ...SETTINGS_RULES],
  },
  java: {
    keywords:
      "abstract assert boolean break byte case catch char class continue default do double else enum extends final finally float for if implements import instanceof int interface long new package private protected public record return sealed short static super switch synchronized this throw throws transient try var void volatile while",
    label: "Java",
    rules: [SLASHES, ANNOTATION],
    spans: [SLASH_BLOCK, TRIPLE_QUOTES],
  },
  javascript: { ...javascript, aliases: "cjs js mjs", label: "JavaScript" },
  json: {
    aliases: "json5 jsonc",
    label: "JSON",
    rules: [SLASHES],
    spans: [SLASH_BLOCK],
  },
  jsx: { ...javascript, aliases: "javascriptreact", label: "JSX" },
  kotlin: {
    aliases: "kt kts",
    keywords:
      "abstract as break by catch class companion constructor continue data do else enum finally for fun if import in inline interface internal is lateinit object open override package private protected public return sealed super suspend this throw try typealias val var when while",
    label: "Kotlin",
    rules: [SLASHES, ANNOTATION],
    spans: [SLASH_BLOCK, TRIPLE_QUOTES],
  },
  lua: {
    keywords:
      "and break do else elseif end for function goto if in local not or repeat return then until while",
    label: "Lua",
    rules: [["--.*", "comment"]],
    spans: [
      ["--[[", "]]", "comment"],
      ["[[", "]]", "string"],
    ],
  },
  markdown: {
    aliases: "md mdx",
    label: "Markdown",
    quotes: "",
    rules: [
      ["^#{1,6}\\s.*", "accent"],
      ["^\\s*>.*", "comment"],
      ["^\\s*(?:[-*+]|\\d+\\.)(?=\\s)", "value"],
      ["`[^`]+`", "string"],
      ["!?\\[[^[\\]]*\\]\\([^()]*\\)", "accent"],
    ],
    spans: [["```", "```", "string"]],
    word: false,
  },
  php: {
    keywords:
      "abstract and array as break case catch class clone const continue declare default do echo else elseif enum extends final finally fn for foreach function global if implements include instanceof interface match namespace new or private protected public readonly require require_once return static switch throw trait try use var while yield",
    label: "PHP",
    rules: [
      SLASHES,
      ["#\\[[^\\]]*\\]", "accent"],
      HASH,
      ["<\\?(?:php|=)?|\\?>", "accent"],
    ],
    spans: [SLASH_BLOCK],
  },
  powershell: {
    aliases: "ps1 psm1 pwsh",
    ignoreCase: true,
    keywords:
      "begin break catch class continue do else elseif end exit filter finally for foreach function if in param process return switch throw trap try until using while",
    label: "PowerShell",
    rules: [HASH, ["[A-Za-z]+-[A-Za-z]\\w+", "accent"]],
    spans: [["<#", "#>", "comment"]],
  },
  python: {
    aliases: "py pyi pyw",
    keywords:
      "and as assert async await break case class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield",
    label: "Python",
    rules: [HASH, ANNOTATION],
    spans: [TRIPLE_QUOTES, TRIPLE_APOSTROPHES],
  },
  ruby: {
    aliases: "gemspec rake rb",
    keywords:
      "alias and begin break case class def do else elsif end ensure for if in module next not or redo rescue retry return self super then unless until when while yield",
    label: "Ruby",
    quotes: "\"'`",
    rules: [HASH, ["::", "accent"], [":[A-Za-z_]\\w*", "value"]],
  },
  rust: {
    aliases: "rs",
    keywords:
      "as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self static struct super trait type unsafe use where while",
    label: "Rust",
    quotes: '"',
    rules: [
      SLASHES,
      ["#!?\\[[^[\\]]*\\]", "accent"],
      // A single quote on its own is a lifetime.
      ["'(?:\\\\.|[^\\\\'])'", "string"],
      ["\\w+!(?=[([{\\s])", "accent"],
    ],
    spans: [SLASH_BLOCK],
  },
  scss: {
    ...css,
    aliases: "less sass",
    label: "SCSS",
    // An address has slashes too, so it goes first.
    rules: [CSS_URL, SLASHES, ...CSS_RULES],
  },
  shell: { ...shell, aliases: "sh shellscript zsh", label: "Shell" },
  sql: {
    aliases: "mysql pgsql postgres postgresql sqlite",
    ignoreCase: true,
    keywords:
      "add all alter and as asc begin between by cascade case check column commit constraint create cross database default delete desc distinct drop else end exists explain foreign from full group having if in index inner insert into is join key left like limit not null offset on or order outer primary references returning right rollback select set table then transaction union unique update using values view when where with",
    label: "SQL",
    rules: [["--.*", "comment"]],
    spans: [SLASH_BLOCK],
  },
  swift: {
    keywords:
      "actor as associatedtype async await break case catch class continue default defer deinit do else enum extension fileprivate final for func guard if import in init inout internal is lazy let mutating open override private protocol public return self static struct super switch throw throws try typealias var weak where while",
    label: "Swift",
    rules: [SLASHES, ANNOTATION],
    spans: [SLASH_BLOCK, TRIPLE_QUOTES],
  },
  toml: {
    ...settings,
    label: "TOML",
    spans: [TRIPLE_QUOTES, TRIPLE_APOSTROPHES],
  },
  tsx: { ...typescript, aliases: "typescriptreact", label: "TSX" },
  typescript: { ...typescript, aliases: "cts mts ts", label: "TypeScript" },
  xml: { ...markup, aliases: "plist rss svg xsd xsl", label: "XML" },
  yaml: {
    aliases: "yml",
    label: "YAML",
    rules: [["[\\w./-]+(?=:(?:\\s|$))", "accent"], ["^---.*", "comment"], HASH],
    // An apostrophe inside a word doesn't open a string.
    word: "[^\\s\"'#,[\\]{}][^\\s,\\]}]*",
  },
};
