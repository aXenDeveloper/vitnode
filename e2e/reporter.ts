import type {
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
} from "@playwright/test/reporter";

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

import { redact } from "../scripts/verification/runtime/redact.ts";
import { isJourneyId, journeyOf } from "./catalog.ts";
import { readRunFile, RUN_FORMAT_VERSION } from "./run-file.ts";

export interface JourneyOutcome {
  areas: readonly string[];
  browser: string;
  durationMs: number;
  failure: null | {
    /** The phase that failed. */
    after: null | string;
    /** `prerequisite` when the setup failed, not the behaviour under test. */
    kind: "prerequisite" | "product" | "timeout";
    message: string;
    phase: null | string;
    server: string;
    visitors: { external: string[]; role: string; route: string }[];
  };
  id: string;
  screenshots: string[];
  status: "failed" | "passed" | "skipped";
  steps: string[];
}

/** `journeys.json`: what Playwright found, and what it saw. */
export interface JourneyReport {
  /** Every `<id>/<browser>` Playwright was going to run. */
  discovered: string[];
  errors: string[];
  formatVersion: typeof RUN_FORMAT_VERSION;
  journeys: JourneyOutcome[];
  runId: string;
  shard: null | { current: number; total: number };
  status: FullResult["status"];
}

const idOf = (test: TestCase): string => test.title.split(" ")[0];

const clean = (text: string): string =>
  redact(stripVTControlCharacters(text), [])
    // Synthetic accounts, but a habit worth keeping.
    .replace(/Synthetic-\w+-1!/g, "[redacted]");

/**
 * Writes one small, scrubbed record per journey. It holds what somebody needs
 * to act on a failure and nothing a raw trace would leak.
 */
export default class JourneyReporter implements Reporter {
  readonly #run = readRunFile();
  readonly #errors: string[] = [];
  readonly #journeys: JourneyOutcome[] = [];
  #discovered: string[] = [];
  #shard: JourneyReport["shard"] = null;

  onBegin(config: { shard: JourneyReport["shard"] }, suite: Suite): void {
    this.#shard = config.shard;
    this.#discovered = suite
      .allTests()
      .map(test => `${idOf(test)}/${test.parent.project()?.name ?? ""}`)
      .sort();
  }

  onError(error: { message?: string }): void {
    this.#errors.push(clean(error.message ?? "Unknown error"));
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const id = idOf(test);
    const browser = test.parent.project()?.name ?? "";
    const phases = result.steps.filter(
      ({ category }) => category === "test.step",
    );
    const failed = phases.find(({ error }) => error !== undefined);
    const passed = phases.filter(({ error }) => error === undefined);
    const attached = (name: string) =>
      result.attachments.find(item => item.name === name)?.body;
    const screenshots = result.attachments
      .filter(
        ({ body, name }) =>
          body && (name === "screenshot" || name.startsWith("evidence:")),
      )
      .map(({ body, name }) => {
        const file = `${id}-${browser}-${name === "screenshot" ? "failure" : name.slice(9)}.png`;
        mkdirSync(join(this.#run.output, "screenshots"), { recursive: true });
        writeFileSync(
          join(this.#run.output, "screenshots", file),
          body as Buffer,
        );

        return `screenshots/${file}`;
      });
    const message = clean(
      result.errors.map(error => error.message ?? "").join("\n"),
    );

    this.#journeys.push({
      areas: isJourneyId(id) ? journeyOf(id).areas : [],
      browser,
      durationMs: result.duration,
      failure:
        result.status === "passed" || result.status === "skipped"
          ? null
          : {
              after: passed.at(-1)?.title ?? null,
              kind: message.includes("Prerequisite failed")
                ? "prerequisite"
                : result.status === "timedOut"
                  ? "timeout"
                  : "product",
              message: message.slice(0, 4000),
              phase: failed?.title ?? null,
              server: clean(attached("server")?.toString() ?? "").slice(-4000),
              visitors: JSON.parse(attached("visitors")?.toString() ?? "[]"),
            },
      id,
      screenshots,
      status:
        result.status === "passed"
          ? "passed"
          : result.status === "skipped"
            ? "skipped"
            : "failed",
      steps: passed.map(({ title }) => title),
    });
  }

  onEnd(result: FullResult): void {
    const report: JourneyReport = {
      discovered: this.#discovered,
      errors: this.#errors,
      formatVersion: RUN_FORMAT_VERSION,
      journeys: this.#journeys.sort((a, b) => a.id.localeCompare(b.id)),
      runId: this.#run.runId,
      shard: this.#shard,
      status: result.status,
    };
    mkdirSync(this.#run.output, { recursive: true });
    writeFileSync(
      join(this.#run.output, "journeys.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
  }

  printsToStdio(): boolean {
    return false;
  }
}
