import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { z } from "zod";

import type { CommandContext, OutputOptions } from "../context";

import { EXIT_CODE, UserError } from "../errors";

interface Options extends OutputOptions {
  file?: string;
  limit?: string;
}

const vitest = z.object({
  success: z.boolean(),
  testResults: z.array(
    z.object({
      assertionResults: z.array(
        z.object({
          failureMessages: z.array(z.string()).optional(),
          fullName: z.string().optional(),
          status: z.string(),
          title: z.string().optional(),
        }),
      ),
      message: z.string().optional(),
      name: z.string(),
      status: z.string(),
    }),
  ),
});

const short = (value: string) =>
  stripVTControlCharacters(value).trim().split(/\r?\n/, 1)[0]?.slice(0, 180) ??
  "";

const testFailures = (text: string): string[] => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new UserError("Invalid JSON. Use the Vitest JSON reporter.");
  }
  const parsed = vitest.safeParse(data);
  if (!parsed.success) throw new UserError("Expected a Vitest JSON report.");

  const errors: string[] = [];
  for (const suite of parsed.data.testResults) {
    const file = short(suite.name);
    const previous = errors.length;
    for (const item of suite.assertionResults) {
      if (item.status !== "failed") continue;
      const title = short(item.fullName ?? item.title ?? "test");
      const message = short(item.failureMessages?.[0] ?? "failed");
      errors.push(`${file} | ${title} | ${message}`);
    }
    if (suite.status === "failed" && errors.length === previous) {
      errors.push(`${file} | ${short(suite.message ?? "suite failed")}`);
    }
  }

  if (!parsed.data.success && errors.length === 0) {
    errors.push("Vitest failed outside a test. Review the full report.");
  }

  return errors;
};

const typeFailures = (text: string) => {
  const issues: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const clean = stripVTControlCharacters(line).trim();
    if (/\berror TS\d+:/.test(clean)) issues.push(short(clean));
  }
  if (text.trim() && !issues.length) {
    throw new UserError("Expected tsc --pretty false output or Vitest JSON.");
  }

  return issues;
};

/** Keep repeated errors visible without printing stacks or successful tests. */
export function summarizeDiagnostics(source: string, limit: number) {
  const text = source.trim();
  const issues = text.startsWith("{") ? testFailures(text) : typeFailures(text);
  const counts = new Map<string, number>();
  for (const issue of issues) counts.set(issue, (counts.get(issue) ?? 0) + 1);

  const lines = [...counts].slice(0, limit).map(([issue, count]) => {
    if (count === 1) return issue;

    return `x${String(count)} ${issue}`;
  });

  return {
    lines,
    omitted: counts.size - lines.length,
    total: issues.length,
  };
}

function readLog(file: string) {
  try {
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024) {
      throw new UserError("Use a regular report file up to 8 MiB.");
    }

    return readFileSync(file, "utf8");
  } catch (cause) {
    if (cause instanceof UserError) throw cause;

    throw new UserError("Cannot read the diagnostics file.", { cause });
  }
}

export async function runDiagnosticsCommand(
  { cwd, ui }: CommandContext,
  { file, limit = "10" }: Options,
): Promise<number> {
  if (!file || !/^(?:[1-9]\d?|100)$/.test(limit)) {
    throw new UserError("Pass a report file and a limit from 1 to 100.");
  }

  const input = readLog(resolve(cwd, file));
  const result = summarizeDiagnostics(input, Number(limit));
  for (const line of result.lines) ui.line(line);
  ui.line(
    `Errors: ${String(result.total)}. Other groups: ${String(result.omitted)}.`,
  );

  return Promise.resolve(result.total ? EXIT_CODE.failure : EXIT_CODE.ok);
}
