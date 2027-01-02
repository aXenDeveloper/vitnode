#!/usr/bin/env node
import { config } from "dotenv";

import { runCli } from "./cli/index.js";
import { localWebUrl } from "./cli/project/local-web-url.js";
import { findViteConfig } from "./cli/project/project.js";
import { holdProcessOutput } from "./cli/ui/capture-output.js";
import { readCliVersion } from "./cli/version.js";

const shell = { ...process.env };
config({ quiet: true });

// An API's `PORT` is not the site's, so only an app's web URL follows it.
if (findViteConfig(process.cwd()) !== null) {
  const webUrl = localWebUrl({
    argv: process.argv.slice(2),
    env: process.env,
    shell,
  });
  if (webUrl !== undefined) process.env.VITNODE_WEB_URL = webUrl;
}

// Taken before a `--json` run replaces them.
const writeOut = process.stdout.write.bind(process.stdout);
const writeErr = process.stderr.write.bind(process.stderr);

// `vitnode … | head` closes the pipe early. The command still finishes its work;
// what it prints after that has no reader left.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
  });
}

const code = await runCli(process.argv.slice(2), {
  captureOutput: holdProcessOutput,
  cwd: process.cwd(),
  env: process.env,
  platform: process.platform,
  signals: process,
  // The CLI keeps its own handle on the real `write`: a build temporarily
  // redirects `process.stdout` to hold back noisy plugin output, and the
  // progress lines must keep reaching the terminal while it does.
  stderr: {
    isTTY: process.stderr.isTTY,
    write: writeErr,
  },
  stdin: process.stdin,
  stdout: {
    get columns() {
      return process.stdout.columns;
    },
    isTTY: process.stdout.isTTY,
    write: writeOut,
  },
  version: readCliVersion(),
});

/** Resolves once everything written so far has been flushed. */
const drain = async (write: typeof writeOut) =>
  new Promise<void>(resolve => {
    write("", () => {
      resolve();
    });
  });

// Exit explicitly - a database client or a file watcher left open by a
// command must not keep the process alive - but only once both streams have
// drained: errors and captured compiler output go to stderr, and a pipe or a
// CI log must never lose the end of them.
await Promise.all([drain(writeOut), drain(writeErr)]);
process.exit(code);
