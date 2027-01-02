import { describe, expect, it } from "vitest";

import { parseColor, parseDatabaseUrl, parseList, parsePort } from "./flags.js";
import { isInteractive } from "./interactive.js";

describe("option values", () => {
  it.each(["#b45309", "#fff", "oklch(0.55 0.16 50)", "rgb(180 83 9 / 90%)"])(
    "accepts the color %s",
    color => {
      expect(parseColor(color)).toBe(color);
    },
  );

  it.each(["red; } body { display: none", "url(x)", "#12", "blurple", ""])(
    "refuses the color %j",
    color => {
      expect(() => parseColor(color)).toThrow("Use a CSS color");
    },
  );

  it("takes plugins separated by spaces or commas, each once", () => {
    const parse = parseList(["blog", "forum"]);

    expect(parse("forum", parse("blog,forum"))).toEqual(["blog", "forum"]);
    expect(() => parse("shop")).toThrow("Allowed choices are blog, forum.");
  });

  it("refuses a port or a database URL the app could not use", () => {
    expect(parsePort("4300")).toBe(4300);
    expect(() => parsePort("0")).toThrow();
    expect(parseDatabaseUrl("postgres://a:b@host/db")).toBe(
      "postgres://a:b@host/db",
    );
    expect(() => parseDatabaseUrl("mysql://a:b@host/db")).toThrow("postgresql");
  });
});

describe("isInteractive", () => {
  const tty = { isTTY: true };

  it("asks only a person at a terminal who did not pass --yes", () => {
    expect(isInteractive({}, { stdin: tty, stdout: tty })).toBe(true);
    expect(isInteractive({ yes: true }, { stdin: tty, stdout: tty })).toBe(
      false,
    );
    expect(isInteractive({}, { stdin: {}, stdout: tty })).toBe(false);
    expect(isInteractive({}, { stdin: tty, stdout: {} })).toBe(false);
  });
});
