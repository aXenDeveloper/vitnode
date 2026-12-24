import { describe, expect, it } from "vitest";

import {
  CODE_LANGUAGES,
  codeLanguageLabel,
  codeLanguageValue,
  tokenizeCode,
} from "./code-block-utils";

/** The colored parts of each line, as `kind:text`. */
const colorsOf = (code: string, language?: string) => {
  const lines = code.split("\n");

  return tokenizeCode(lines, language).map((tokens, index) =>
    tokens.map(
      ({ end, kind, start }) => `${kind}:${lines[index].slice(start, end)}`,
    ),
  );
};

describe("tokenizeCode", () => {
  // One line each, with what sets the language apart.
  it.each([
    ["bash", "apt-get install a#b # c", ["accent:apt-get", "comment:# c"]],
    ["bash", '$ echo "x"', ["accent:$ echo", 'string:"x"']],
    ["c", "#include <a.h> // b", ["accent:#include", "comment:// b"]],
    ["cpp", "auto x = nullptr;", ["accent:auto", "accent:nullptr"]],
    [
      "csharp",
      "foreach (var a in b)",
      ["accent:foreach", "accent:var", "accent:in"],
    ],
    [
      "css",
      "color: #fff; /* a */",
      ["accent:color", "value:#fff", "comment:/* a */"],
    ],
    [
      "css",
      "width: calc(1.5rem - 10%);",
      ["accent:width", "accent:calc", "value:1.5rem", "value:10%"],
    ],
    ["css", "a:hover {", []],
    [
      "dart",
      "@override late final a;",
      ["accent:@override", "accent:late", "accent:final"],
    ],
    ["diff", "+a", ["string:+a"]],
    ["diff", "-a", ["removed:-a"]],
    ["diff", "--- a/x", ["comment:--- a/x"]],
    ["diff", "@@ -1 +1 @@", ["accent:@@ -1 +1 @@"]],
    ["dockerfile", "RUN bun install", ["accent:RUN"]],
    ["go", "func add(a int) {", ["accent:func", "accent:add"]],
    [
      "graphql",
      "query A @b { c } # d",
      ["accent:query", "accent:@b", "comment:# d"],
    ],
    [
      "html",
      `<a href="x">Don't = "no"</a>`,
      ["accent:<a", "value:href", 'string:="x"', "accent:</a"],
    ],
    ["ini", "; a", ["comment:; a"]],
    ["ini", "KEY=a", ["accent:KEY"]],
    [
      "java",
      "@Override public int a() {",
      ["accent:@Override", "accent:public", "accent:int", "accent:a"],
    ],
    [
      "javascript",
      "const a = f(1.5) // b",
      ["accent:const", "accent:f", "value:1.5", "comment:// b"],
    ],
    [
      "json",
      '{"a": [1, true, null]}',
      ['string:"a"', "value:1", "value:true", "value:null"],
    ],
    ["jsx", "return <A b={1} />", ["accent:return", "value:1"]],
    ["kotlin", "val a = when (b)", ["accent:val", "accent:when"]],
    [
      "lua",
      "local a = nil -- b",
      ["accent:local", "value:nil", "comment:-- b"],
    ],
    ["markdown", "## A `b`", ["accent:## A `b`"]],
    [
      "markdown",
      "- `b` [c](d) it's",
      ["value:-", "string:`b`", "accent:[c](d)"],
    ],
    [
      "php",
      "<?php $a = b('c'); # d",
      ["accent:<?php", "accent:b", "string:'c'", "comment:# d"],
    ],
    ["powershell", "Get-Item $a # b", ["accent:Get-Item", "comment:# b"]],
    [
      "python",
      "@app.get return None # a",
      ["accent:@app.get", "accent:return", "value:None", "comment:# a"],
    ],
    ["ruby", "def a; :b; end", ["accent:def", "value::b", "accent:end"]],
    ["rust", "fn f<'a>(x: &'a str) { 'c' }", ["accent:fn", "string:'c'"]],
    ["rust", 'println!("a")', ["accent:println!", 'string:"a"']],
    [
      "scss",
      "$a: url(http://b.c); // d",
      ["accent:$a", "string:url(http://b.c)", "comment:// d"],
    ],
    ["shell", "ls -la", ["accent:ls"]],
    [
      "sql",
      "select a FROM b -- c",
      ["accent:select", "accent:FROM", "comment:-- c"],
    ],
    ["swift", "guard let a = nil", ["accent:guard", "accent:let", "value:nil"]],
    ["toml", "[a.b]", ["accent:[a.b]"]],
    ["toml", 'a = "b" # c', ["accent:a", 'string:"b"', "comment:# c"]],
    ["tsx", "interface A extends B", ["accent:interface", "accent:extends"]],
    ["typescript", "type A = keyof B", ["accent:type", "accent:keyof"]],
    ["xml", '<a:b c="d"/>', ["accent:<a:b", "value:c", 'string:="d"']],
    ["yaml", "a: don't # b", ["accent:a", "comment:# b"]],
    ["yaml", "url: http://a#b", ["accent:url"]],
    ["yaml", "- n: 3", ["accent:n", "value:3"]],
  ])("%s: %s", (language, line, expected) => {
    expect(colorsOf(line, language)).toEqual([expected]);
  });

  it.each([
    [
      "typescript",
      "/* a\n * don't\n */ const",
      [["comment:/* a"], ["comment: * don't"], ["comment: */", "accent:const"]],
    ],
    ["javascript", "`a\nb` + 1", [["string:`a"], ["string:b`", "value:1"]]],
    [
      "python",
      '"""a\nit\'s"""\nreturn',
      [['string:"""a'], ['string:it\'s"""'], ["accent:return"]],
    ],
    [
      "html",
      "<!-- a\nb --><p>",
      [["comment:<!-- a"], ["comment:b -->", "accent:<p"]],
    ],
    [
      "lua",
      "--[[ a\nb ]] local",
      [["comment:--[[ a"], ["comment:b ]]", "accent:local"]],
    ],
    [
      "markdown",
      "```\n# a\n```\n# b",
      [["string:```"], ["string:# a"], ["string:```"], ["accent:# b"]],
    ],
  ])(
    "follows a comment or string over several lines: %s",
    (language, code, expected) => {
      expect(colorsOf(code, language)).toEqual(expected);
    },
  );

  it("doesn't end a string at an escaped quote", () => {
    expect(colorsOf(String.raw`"a\"b" 1`, "javascript")).toEqual([
      [String.raw`string:"a\"b"`, "value:1"],
    ]);
    expect(colorsOf("`a\\`b` 1", "javascript")).toEqual([
      ["string:`a\\`b`", "value:1"],
    ]);
  });

  it("leaves a comment mark inside a string alone", () => {
    expect(colorsOf('"https://a.b" 1', "typescript")).toEqual([
      ['string:"https://a.b"', "value:1"],
    ]);
  });

  it("colors an unfinished string to the end of its line only", () => {
    expect(colorsOf('"a\n1', "javascript")).toEqual([
      ['string:"a'],
      ["value:1"],
    ]);
  });

  it("starts every snippet fresh", () => {
    colorsOf("/* never closed", "css");
    expect(colorsOf("color: red", "css")).toEqual([["accent:color"]]);
  });

  it.each([undefined, "text", "brainfuck"])(
    "keeps a line per line of plain text for %s",
    language => {
      expect(colorsOf("const a = 1\n\nb", language)).toEqual([[], [], []]);
    },
  );

  const MIXED =
    '/* a */ // b\n<!-- c --> <d e=\'f\'>\n# g "h" \'i `j`\n\n- k: 1.5 @l $m\n--[[ n\n""" o\n+p(q) \\" ]] */ -->';

  it.each(CODE_LANGUAGES.map(({ value }) => value))(
    "%s gives ranges in order, inside their line",
    language => {
      const lines = MIXED.split("\n");
      const colored = tokenizeCode(lines, language);
      expect(colored).toHaveLength(lines.length);
      for (const [index, tokens] of colored.entries()) {
        let position = 0;
        for (const { end, start } of tokens) {
          expect(start).toBeGreaterThanOrEqual(position);
          expect(end).toBeGreaterThan(start);
          position = end;
        }
        expect(position).toBeLessThanOrEqual(lines[index].length);
      }
    },
  );
});

describe("language names", () => {
  it.each([
    ["ts", "typescript", "TypeScript"],
    ["YML", "yaml", "YAML"],
    ["c++", "cpp", "C++"],
    ["typescriptreact", "tsx", "TSX"],
  ])("%s stands for %s", (name, value, label) => {
    expect(codeLanguageValue(name)).toBe(value);
    expect(codeLanguageLabel(name)).toBe(label);
  });

  it.each([null, undefined, "", "text", "constructor"])(
    "has no language for %j",
    name => {
      expect(codeLanguageValue(name)).toBeUndefined();
      expect(codeLanguageLabel(name)).toBeUndefined();
    },
  );
});
