#!/usr/bin/env node
// Run from the VitNode root on macOS or Linux. Default command is bun run dev.
// bun run dev:memory [-- command arg ...]
// Only fixed process labels, workspace names, PIDs and RSS are written to CSV.
// RSS includes shared pages. Samples may miss very short-lived processes.
import { execFileSync, spawn } from "node:child_process";
import {
  appendFileSync,
  mkdtempSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const argv = process.argv.slice(2);
if (argv[0] === "--") argv.shift();
if (!argv.length) argv.push("bun", "run", "dev");
const file = join(mkdtempSync(join(tmpdir(), "vitnode-")), "rss.csv");
writeFileSync(file, "utc,pid,ppid,workspace,role,rss_MiB\n", { mode: 0o600 });
console.error("[memory] " + file);
const app = spawn(argv[0], argv.slice(1), { stdio: "inherit" });
const location = new Map(),
  peaks = new Map();
let high = 0,
  last = 0,
  failure = false;

function workspace(cwd) {
  return (
    cwd.match(/\/((?:apps|plugins|packages)\/[a-zA-Z0-9._-]+)(?:\/|$)/)?.[1] ||
    "root"
  );
}
function locate(ids) {
  if (!ids.length) return;
  for (const id of ids) location.set(id, "unknown");
  if (process.platform === "linux") {
    for (const id of ids) {
      try {
        location.set(id, workspace(readlinkSync("/proc/" + id + "/cwd")));
      } catch {}
    }
  } else {
    let output;
    try {
      output = execFileSync(
        "lsof",
        ["-a", "-d", "cwd", "-p", ids.join(","), "-Fpn"],
        {
          encoding: "utf8",
          timeout: 1200,
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
    } catch (e) {
      output = String(e.stdout || "");
    }
    let id;
    for (const line of output.split("\n")) {
      if (line.startsWith("p")) id = Number(line.slice(1));
      if (line.startsWith("n") && ids.includes(id))
        location.set(id, workspace(line.slice(1)));
    }
  }
}
function label(cmd, where) {
  if (/package-watch\.(?:js|ts)/.test(cmd)) return "tsdown-watch";
  if (/\/(?:tsc|tsgo)(?:\.js)?(?: |$)|--emitDeclarationOnly/.test(cmd))
    return cmd.includes("--noCheck") ? "tsc-emit" : "tsc";
  if (where === "apps/demo" && /vitnode|vite/.test(cmd)) return "demo-dev";
  if (where === "apps/api" && /--watch/.test(cmd)) return "api-watch";
  if (/\bturbo\b/.test(cmd)) return "turbo";
  if (/\bvitnode\b|scripts\.js/.test(cmd)) return "cli";
  return "other";
}
function sample() {
  if (!app.pid) return;
  const lines = execFileSync(
    "ps",
    ["-A", "-ww", "-o", "pid=,ppid=,rss=,command="],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: 2500 },
  ).split("\n");
  const tree = new Map(),
    all = new Map();
  for (const line of lines) {
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const pid = +m[1],
      parent = +m[2];
    all.set(pid, { pid, parent, mb: +m[3] / 1024, cmd: m[4] });
    if (!tree.has(parent)) tree.set(parent, []);
    tree.get(parent).push(pid);
  }
  const ids = new Set([app.pid]);
  for (const id of ids) for (const child of tree.get(id) || []) ids.add(child);
  for (const id of location.keys()) if (!ids.has(id)) location.delete(id);
  locate([...ids].filter(id => !location.has(id)));
  const now = new Date().toISOString();
  let total = 0,
    rows = "";
  for (const id of ids) {
    const p = all.get(id);
    if (!p) continue;
    const pkg = location.get(id),
      role = label(p.cmd, pkg);
    total += p.mb;
    rows += [now, id, p.parent, pkg, role, p.mb.toFixed(1)].join(",") + "\n";
    const key = pkg + " " + role;
    if ((peaks.get(key)?.mb ?? -1) < p.mb)
      peaks.set(key, { key, id, mb: p.mb });
  }
  if (!rows) return;
  high = Math.max(high, total);
  appendFileSync(
    file,
    rows + [now, 0, 0, "all", "sum", total.toFixed(1)].join(",") + "\n",
  );
  if (Date.now() - last > 15000) {
    console.error(
      "[memory] RSS " +
        Math.round(total) +
        " MiB | peak " +
        Math.round(high) +
        " MiB",
    );
    last = Date.now();
  }
}
function measure() {
  try {
    sample();
  } catch (e) {
    if (!failure) console.error("[memory] sampling error", e.code || e.name);
    failure = true;
  }
}
const timer = setInterval(measure, 1000);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => app.kill(signal));
app.once("error", e => console.error("[memory] launch error", e.code));
app.once("close", (code, signal) => {
  clearInterval(timer);
  console.error(
    "[memory] exit " +
      (signal || code) +
      " | peak sum RSS " +
      Math.round(high) +
      " MiB",
  );
  for (const p of [...peaks.values()].sort((a, b) => b.mb - a.mb).slice(0, 12))
    console.error(
      p.key +
        " | PID " +
        p.id +
        " | peak process RSS " +
        Math.round(p.mb) +
        " MiB",
    );
  console.error("[memory] " + file);
  process.exitCode =
    code === null ? (signal === "SIGINT" ? 130 : 1) : code < 0 ? 1 : code;
});
measure();
