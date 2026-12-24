import { codeLanguageValue } from "@/components/ui/code-block-utils";

const nameOf = (filename: string) =>
  filename.trim().split(/[/\\]/).at(-1)?.toLowerCase() ?? "";

const extensionOf = (filename: string) =>
  /\.([a-z][\w+]*)$/.exec(nameOf(filename))?.[1];

/** The language a file name stands for, if its code gets colors. */
export const languageOfFilename = (filename: string): null | string => {
  const name = nameOf(filename);
  if (/^(?:dockerfile|containerfile)(?:\.|$)/.test(name)) return "dockerfile";
  if (/^(?:gemfile|rakefile)$/.test(name)) return "ruby";
  if (/^\.env(?:\.|$)/.test(name)) return "ini";

  return codeLanguageValue(extensionOf(filename)) ?? null;
};

// A few lines give a language away. Reading more would slow down typing.
const MAX_CODE_LENGTH = 4000;

const countMatches = (code: string, patterns: readonly RegExp[]) =>
  patterns.filter(pattern => pattern.test(code)).length;

const JAVASCRIPT = [
  /^\s*import\s(?:[^\n;]*\sfrom\s*)?["']/m,
  /^\s*export\s+(?:default|const|let|function|class|async|\*|\{)/m,
  /\b(?:const|let|var)\s+(?:\w+|\{[^}\n]*\}|\[[^\]\n]*\])\s*(?::[^=\n]+)?=/,
  /^\s*class\s+\w+[^\n:{]*\{/m,
  /[(=,]\s*(?:async\s*)?(?:\w+|\([^()\n]*\))\s*=>/,
  /\bfunction\s*\*?\s*\w*\s*\(/,
  /\bconsole\.\w+\(/,
  /\brequire\(["']/,
  /[!=]==/,
];

const TYPESCRIPT = [
  /^\s*(?:export\s+)?(?:declare\s+)?interface\s+\w+[^\n{]*\{/m,
  /^\s*(?:export\s+)?(?:declare\s+)?type\s+\w+(?:<[^\n>]*>)?\s*=/m,
  /^\s*(?:export\s+)?(?:const\s+)?enum\s+\w+\s*\{/m,
  /^\s*import\s+type\s|^\s*import\s*\{[^}]*\btype\s/m,
  /\b(?:const|let|var)\s+\w+\s*:\s*[\w({[]/,
  /[(,;{]\s*\w+\??\s*:\s*(?:any|bigint|boolean|never|number|string|unknown|void)\b/,
  /\((?:\w+|\{[^}]*\})\??\s*:\s*[A-Z]/,
  /\)\s*:\s*[\w.<>[\]| ]+(?:=>|\{)/,
  /\b(?:as\s+(?:any|const|number|string|unknown)|satisfies\s+[A-Z]\w*)\b/,
];

const PYTHON = [
  /^\s*(?:async\s+)?def\s+\w+\s*\(/m,
  /^\s*class\s+\w+(?:\([^)\n]*\))?:/m,
  // With its indented body, as a sentence can end in a colon too.
  /^\s*(?:if|elif|for|while|with|try|except|else|finally)\b[^\n{]*:[ \t]*(?:#[^\n]*)?\n[ \t]+[^\s*-]/m,
  /^\s*from\s+[\w.]+\s+import\s/m,
  // With a line after it: `import React` may still become JavaScript.
  /^import\s+[\w.]+(?:\s+as\s+\w+)?[ \t]*\n/m,
  /^\s*print\(/m,
];

const SHELL = [
  /^\s*(?:\$\s+)?(?:sudo\s+)?(?:apt-get|bunx|chmod|chown|curl|docker|git|kubectl|mkdir|npm|npx|pip3?|pnpm|psql|scp|ssh|wget)\s+\S/m,
  // Words people also use in a sentence, so these need more than an argument.
  /^\s*(?:\$\s+)?(?:sudo\s+)?(?:apt|brew|bun|cargo|make|uv|yarn)\s+(?:add|build|create|dev|install|remove|run|start|test|update|x)\b/m,
  /^\s*(?:\$\s+)?(?:cat|cd|cp|echo|find|grep|head|ls|mv|node|python3?|rm|sed|source|tail|tar|touch)\s(?:[^\n]*\s)?(?:-{1,2}\w|[.~]{0,2}\/|["'$]|&&|\||>{1,2}|[\w-]+\.(?:js|json|md|mjs|py|sh|ts|txt)\b)/m,
  /^\s*export\s+[A-Z_][A-Z\d_]*=/m,
  /^\s*(?:if\s+\[|fi$|done$|esac$)/m,
];

/**
 * Languages with something of their own, in the order they are tried. They go
 * before JavaScript and Python, which share many words with them.
 */
const DISTINCT: [language: string, patterns: RegExp[]][] = [
  ["php", [/<\?php\b/]],
  ["xml", [/^<\?xml\s/, /^<svg\s[^>]*xmlns/]],
  [
    "html",
    [/^<!doctype\s+html/i, /^<html[\s>]/i, /^<(?:script|template)[\s>]/],
  ],
  ["diff", [/^diff --git /m, /^@@ -\d+(?:,\d+)? \+\d+/m]],
  [
    "dockerfile",
    [
      /^FROM\s+\S+[^\n]*\n(?:[^\n]*\n)*?(?:ARG|CMD|COPY|ENTRYPOINT|ENV|EXPOSE|RUN|USER|WORKDIR)\s/m,
    ],
  ],
  ["cpp", [/^\s*#include\s*<\w+>/m, /\bstd::\w/]],
  ["c", [/^\s*#include\s*[<"][\w./]+\.h[">]/m]],
  [
    "csharp",
    [
      /^using\s+(?:static\s+)?[A-Z][\w.]*;/m,
      /\bConsole\.(?:Read|Write)/,
      /\{\s*get;\s*(?:(?:init|private\s+set|set);)?\s*\}/,
    ],
  ],
  [
    "java",
    [
      /^import\s+(?:static\s+)?[a-z]\w*(?:\.\w+)+(?:\.\*)?;/m,
      /^package\s+[\w.]+;/m,
      /\bSystem\.out\.print/,
      /\bpublic\s+static\s+void\s+main\b/,
    ],
  ],
  ["dart", [/^import\s+'(?:dart|package):/m]],
  [
    "rust",
    [
      /\bfn\s+\w+(?:<[^\n>]*>)?\(/,
      /\blet\s+mut\s/,
      /\b(?:e?print|e?println|vec|format|panic)!\s*[([]/,
      /^\s*use\s+(?:crate|self|std|super)::/m,
      /^\s*impl\b[^\n]*\{/m,
    ],
  ],
  [
    "swift",
    [
      /^import\s+(?:Foundation|SwiftUI|UIKit)\b/m,
      /\bfunc\s+\w+\([^)\n]*\)\s*(?:async\s+)?(?:throws\s*)?->/,
      /\bfunc\s+\w+\([^)\n]*\w\s*:\s/,
      /\bguard\s+let\s/,
    ],
  ],
  [
    "go",
    [
      /^package\s+\w+[ \t]*$/m,
      /^func\s+(?:\([^)\n]*\)\s*)?\w+\(/m,
      /^\s*(?:\w+,\s*)*\w+\s*:=\s/m,
    ],
  ],
  [
    "kotlin",
    [
      /\bfun\s+(?:\w+\.)?\w+\(/,
      /\bval\s+\w+\s*(?::\s*[\w<>?]+\s*)?=\s/,
      /^\s*data\s+class\s+\w+\(/m,
    ],
  ],
  [
    "ruby",
    [
      /^\s*(?:class|def|module)\s+[\w.:?!]+[^\n:{]*\n(?:[^\n]*\n)*?\s*end\b/m,
      /\bdo\s*\|\w+(?:,\s*\w+)*\|/,
      /^\s*puts\s+["'\w]/m,
      /^\s*require(?:_relative)?\s+['"]/m,
    ],
  ],
  ["lua", [/^\s*local\s+(?:function\s+\w+|\w+\s*=)/m]],
  [
    "powershell",
    [
      /^\s*(?:\$\w+\s*=\s*)?(?:Add|Copy|Export|Get|Import|Install|Invoke|New|Remove|Set|Start|Stop|Test|Write)-[A-Z]\w+\s+[-"'$.\\]/m,
    ],
  ],
  [
    "graphql",
    [
      /^\s*(?:fragment\s+\w+\s+on|mutation|query|subscription)\b[^\n({]*(?:\([^)\n]*\))?[^\n{]*\{/m,
      /^\s*(?:input|type)\s+\w+[^\n={]*\{\s*\n\s*\w+(?:\([^)\n]*\))?\s*:\s*\[?\w+/m,
    ],
  ],
  ["markdown", [/^#{1,6}\s\S[^\n]*\n(?:[^\n]*\n)*?(?:```|[^\n]*\]\(\S+\))/m]],
];

/** Looser signs, only tried when the code isn't JavaScript, Python or shell. */
const LOOSE: [language: string, patterns: RegExp[]][] = [
  [
    "sql",
    [
      /^(?:SELECT\s[\s\S]+?\sFROM|INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|(?:ALTER|CREATE|DROP)\s+(?:DATABASE|INDEX|TABLE|TYPE|(?:UNIQUE|OR)\s|VIEW)|WITH\s+\w+\s+AS\s*\()\s?/m,
      /^\s*(?:select\s+\*\s+from|insert\s+into\s+\S+\s*\(|delete\s+from\s+\S+\s+where|(?:alter|create|drop)\s+table\s[^\n]*[(;])\s?/im,
    ],
  ],
  [
    "scss",
    [
      /^\s*\$[\w-]+\s*:[^\n]*;/m,
      /^\s*@(?:include|mixin|use)\s/m,
      /[{;]\s*&[\s.:-]/,
    ],
  ],
  [
    "css",
    [
      /(?:^|\})\s*[*.#:@\w[][^\n{};]*\{\s*(?:--)?[\w-]+\s*:\s*[^\n{};]+[;}]/m,
      /^\s*@(?:import|media)\s[^\n]*[;{]/m,
    ],
  ],
  [
    "html",
    [
      /<([a-z][\w-]*)(?:\s[^<>]*)?>[\s\S]*<\/\1>/,
      /^<(?:br|hr|img|input|link|meta)\b[^<>]*>/,
    ],
  ],
  ["toml", [/^\[+[\w."-]+\]+[ \t]*\n\s*[\w.-]+\s*=\s/m]],
  [
    "yaml",
    [
      /^---[ \t]*\n\s*[\w-]+:/,
      /^[a-z][\w-]*:[ \t]*\n[ \t]+(?:-[ \t]+)?[\w./-]+:(?:\s|$)/m,
    ],
  ],
  ["markdown", [/^#{2,6}\s\S/m]],
];

const languageBySigns = (
  code: string,
  languages: readonly [string, readonly RegExp[]][],
) =>
  languages.find(([, patterns]) =>
    patterns.some(pattern => pattern.test(code)),
  )?.[0] ?? null;

const JSX_CLOSED = /<\/[A-Za-z][\w.]*>|<\/>|\s\/>/;
const JSX_ONLY = /\sclassName=|<[A-Za-z][\w.]*\s[^<>]*[\w-]+=\{/;

const isJson = (code: string) => {
  // Still being typed, so it doesn't parse yet.
  if (/^\{\s*"(?:[^"\\\n]|\\.)*"\s*:/.test(code)) return true;
  if (!/^[[{]/.test(code) || code.length < 3) return false;
  try {
    JSON.parse(code);

    return true;
  } catch {
    return /^\[\s*\{\s*"(?:[^"\\\n]|\\.)*"\s*:/.test(code);
  }
};

/** The language some code looks written in, or `null` when nothing gives it away. */
export const languageOfCode = (source: string): null | string => {
  const code = source.slice(0, MAX_CODE_LENGTH).trim();
  if (code === "") return null;

  const interpreter = /^#![^\n]*\b(bash|node|python|sh|zsh)/.exec(code)?.[1];
  if (interpreter === "node") return "javascript";
  if (interpreter === "sh" || interpreter === "zsh") return "shell";
  if (interpreter) return interpreter;

  if (isJson(code)) return "json";

  const distinct = languageBySigns(code, DISTINCT);
  if (distinct) return distinct;

  const typed = countMatches(code, TYPESCRIPT);
  const isJsx = JSX_CLOSED.test(code);
  const script =
    typed +
    countMatches(code, JAVASCRIPT) +
    (isJsx && JSX_ONLY.test(code) ? 1 : 0);
  const python = countMatches(code, PYTHON);
  if (script > 0 && script >= python) {
    if (isJsx) return typed > 0 ? "tsx" : "jsx";

    return typed > 0 ? "typescript" : "javascript";
  }
  if (python > 0) return "python";
  if (countMatches(code, SHELL) > 0) return "bash";

  return languageBySigns(code, LOOSE);
};

/**
 * The language to show for a block nobody picked one for. The file extension
 * decides when there is one, then the code. `current`, detected earlier, stays
 * while an edit leaves the code unclear, so the colors don't come and go.
 */
export const detectCodeLanguage = ({
  code,
  current,
  filename,
}: {
  code: string;
  current: null | string;
  filename: string;
}): null | string => {
  const named = languageOfFilename(filename);
  if (named !== null || extensionOf(filename)) return named;
  if (code.trim() === "") return null;

  return languageOfCode(code) ?? current;
};
