import { describe, expect, it } from "vitest";

import { CODE_LANGUAGES } from "@/components/ui/code-block-utils";

import {
  detectCodeLanguage,
  languageOfCode,
  languageOfFilename,
} from "./detect-language";

const SAMPLES: Record<string, string[]> = {
  bash: [
    "npm install @vitnode/core",
    "$ bun run dev",
    "python3 brew.py >> brews.txt\ntail -n 5 brews.txt",
    "export FOO=bar",
    "# Install\nbun install\n# Run\nbun run dev",
    "#!/usr/bin/env bash\nset -e",
  ],
  c: ["#include <stdio.h>\nint main(void) {"],
  cpp: ["#include <iostream>\nint main() { std::cout << 1; }"],
  csharp: [
    'using System;\nConsole.WriteLine("a");',
    "public class A { public int B { get; set; } }",
  ],
  css: [
    "body { color: red }",
    ".a {\n  color: red;\n}",
    "@media (min-width: 1px) {\n  .a { color: red; }\n}",
  ],
  dart: ["import 'package:flutter/material.dart';\nvoid main() {}"],
  diff: ["diff --git a/x b/x", "@@ -1,2 +1,3 @@\n-a\n+b"],
  dockerfile: ["FROM oven/bun:1\nWORKDIR /app\nRUN bun install"],
  go: [
    'package main\n\nimport "fmt"',
    "func main() {\n\tx := 1\n}",
    "func (b *Brew) Pour() {",
  ],
  graphql: ["query Me {\n  me { id }\n}", "type User {\n  id: ID!\n}"],
  html: [
    "<!DOCTYPE html>\n<html><script>const a = 1</script></html>",
    "<ul>\n  <li>a</li>\n</ul>",
  ],
  java: [
    "import java.util.List;\npublic class A {}",
    "public class Main {\n  public static void main(String[] args) {",
  ],
  javascript: [
    "const a = 1;",
    'import React from "react"',
    "items.map(x => x.id)",
    "class Foo {\n  constructor() {}\n}",
    "switch (x) {\n  case 1:\n    console.log(x)\n}",
    "foo({ a: 1, b: Foo })\nconst z = 1",
    "#!/usr/bin/env node",
  ],
  json: ['{\n  "a": 1', '[{"a": 1}]', '{ "scripts": { "dev": "vite" } }'],
  jsx: [
    'export const A = () => <div className="x">hi</div>',
    "<Button onClick={save}>Save</Button>",
  ],
  kotlin: ['fun main() {\n    println("a")\n}', "val a = 1"],
  lua: ["local x = 1"],
  markdown: ["# Title\n\nSee [a](https://b.c)", "## Setup\ntext"],
  php: ["<?php\necho 'a';"],
  powershell: ["Get-ChildItem -Path C:\\"],
  python: [
    "def f(a):\n    return a",
    "class A:\n    def b(self):\n        pass",
    "import os\nprint(os.name)",
    "from a import b",
    "for i in range(3):\n  print(i)",
  ],
  ruby: ['def hi\n  puts "a"\nend', "def hi(a)\n  a\nend", "[1].each do |x|\n"],
  rust: ['fn main() {\n    println!("a");\n}', "let mut a = 1;"],
  scss: ["$a: 1px;\n.b { color: $a; }", ".a {\n  &:hover { color: red; }\n}"],
  shell: ["#!/bin/sh\nls"],
  sql: [
    "SELECT * FROM users;",
    "select * from users",
    "CREATE TABLE a (id int);",
    "create table a (id int)",
    "INSERT INTO a VALUES (1)",
  ],
  swift: [
    "func add(a: Int, b: Int) -> Int {",
    "import SwiftUI\nstruct A: View {}",
  ],
  toml: ['[package]\nname = "a"'],
  tsx: [
    "const Page = ({ id }: { id: string }) => {\n  return <main>{id}</main>\n}",
    "export const A = ({ a }: Props) => <B a={a} />",
  ],
  typescript: [
    "const a: number = 1",
    "interface Pour {\n  at: number;",
    "type A = { b: string }",
    "import type { A } from './a'",
    "export const water = (dose: number) => dose",
    "async function f(id: string): Promise<User> {",
  ],
  xml: ['<?xml version="1.0"?>\n<a/>'],
  yaml: [
    "services:\n  web:\n    image: a",
    "on:\n  push:\n    branches: [main]",
  ],
};

describe("languageOfCode", () => {
  it.each(
    Object.entries(SAMPLES).flatMap(([language, samples]) =>
      samples.map(code => ({ code, language })),
    ),
  )("$language: $code", ({ code, language }) => {
    expect(languageOfCode(code)).toBe(language);
  });

  it("has a sample of every language except INI, known by its file name", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(
      CODE_LANGUAGES.map(({ value }) => value)
        .filter(value => value !== "ini")
        .sort(),
    );
  });

  it.each([
    "",
    "00:00  charge at 200 °C\n08:40  first crack\n10:30  drop",
    "Dose: 15 g\nWater: 250 g",
    "Ingredients:\n  - milk\n  - oats",
    "with milk:\n  - oat",
    "for example:",
    "Make coffee first, then let me know.",
    "Let me know if it works = great",
    "Select a good bean from the list",
    "Update your grinder and set it to 5",
    "Create table reservations",
    "From Lisbon\nRun every day",
    "Import java beans",
    "brew 15 g with 250 g water",
    "cat sat on the mat",
    "head over to the shop",
    "We had fun (really)",
    "Set-up day - tomorrow",
    "Water => coffee",
    "a < b and c > d",
    "# 1 tip: have fun",
  ])("leaves ordinary writing plain: %s", text => {
    expect(languageOfCode(text)).toBeNull();
  });

  it("waits for enough code to tell", () => {
    expect(languageOfCode("import React")).toBeNull();
    expect(languageOfCode("tds = 1.38  # trust me")).toBeNull();
  });
});

describe("languageOfFilename", () => {
  it.each([
    ["app.js", "javascript"],
    ["app.tsx", "tsx"],
    [".tsx", "tsx"],
    ["APP.JSX", "jsx"],
    ["index.d.ts", "typescript"],
    ["src/brew.py", "python"],
    ["src\\Program.cs", "csharp"],
    ["main.c++", "cpp"],
    ["compose.yml", "yaml"],
    ["Page.vue", "html"],
    ["Dockerfile", "dockerfile"],
    ["apps/web/Dockerfile.dev", "dockerfile"],
    ["Gemfile", "ruby"],
    [".env", "ini"],
    [".env.local", "ini"],
  ])("%s is %s", (filename, language) => {
    expect(languageOfFilename(filename)).toBe(language);
  });

  it.each(["", "notes", "notes.txt", "brew v1.2", "a.js.bak"])(
    "doesn't know %j",
    filename => {
      expect(languageOfFilename(filename)).toBeNull();
    },
  );
});

describe("detectCodeLanguage", () => {
  const code = "const a: number = 1";

  it("goes by the file name before the code", () => {
    expect(
      detectCodeLanguage({ code, current: null, filename: "app.py" }),
    ).toBe("python");
    expect(
      detectCodeLanguage({ code, current: null, filename: "Dockerfile" }),
    ).toBe("dockerfile");
  });

  it("stays plain for an extension without colors, whatever the code", () => {
    expect(
      detectCodeLanguage({
        code,
        current: "typescript",
        filename: "notes.txt",
      }),
    ).toBeNull();
  });

  it("goes by the code when the name has no extension", () => {
    expect(detectCodeLanguage({ code, current: null, filename: "app" })).toBe(
      "typescript",
    );
  });

  it("keeps the earlier language while an edit leaves the code unclear", () => {
    expect(
      detectCodeLanguage({
        code: "const",
        current: "typescript",
        filename: "",
      }),
    ).toBe("typescript");
  });

  it("starts over once the code is gone", () => {
    expect(
      detectCodeLanguage({ code: " \n", current: "typescript", filename: "" }),
    ).toBeNull();
  });
});
