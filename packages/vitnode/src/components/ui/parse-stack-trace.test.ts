import { describe, expect, it } from "vitest";

import { parseStackTrace } from "./parse-stack-trace";

describe("parseStackTrace", () => {
  it("keeps a multiline message, duplicate calls and browser locations in order", () => {
    const trace = parseStackTrace(
      [
        "Error: Import failed",
        "Missing manifest",
        "    at async load (C:\\my app\\load.ts:7:2)",
        "    at /app/jobs.ts:11:4",
        "    at /app/jobs.ts:11:4",
        "start@https://example.com:3000/main.js:5:9",
      ].join("\r\n"),
    );

    expect(trace?.message).toBe("Error: Import failed\nMissing manifest");
    expect(trace?.frames).toEqual([
      {
        location: "C:\\my app\\load.ts:7:2",
        name: "async load",
        sourceLine: 2,
      },
      { location: "/app/jobs.ts:11:4", name: "", sourceLine: 3 },
      { location: "/app/jobs.ts:11:4", name: "", sourceLine: 4 },
      {
        location: "https://example.com:3000/main.js:5:9",
        name: "start",
        sourceLine: 5,
      },
    ]);
  });

  it.each([
    "",
    "Task completed at 11:10:15",
    "at run (unknown)",
    "at /app.ts:1:2\n".repeat(501),
  ])("falls back to the full log for unsupported input %#", value => {
    expect(parseStackTrace(value)).toBeNull();
  });
});
