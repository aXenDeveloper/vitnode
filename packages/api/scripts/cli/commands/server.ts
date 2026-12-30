import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { CommandContext, OutputOptions } from "../context";

import { EXIT_CODE, RuntimeError, UserError } from "../errors";

const plans = {
  backup: "Create a verified PostgreSQL dump and a local uploads archive.",
  deploy: "Fetch, back up, migrate and check the new release.",
  open: "Confirm the administrator and open the site.",
  resume: "Resume the release timer if automatic deployments were selected.",
  rollback: "Pause automatic deployments and restore the previous app images.",
  setup: "Check Ubuntu, configure Docker, Caddy, backups and deploy from Git.",
  status: "Read the active release, timers and local readiness.",
  update: "Replace the controller and keep settings and data.",
};

interface ServerOptions extends OutputOptions {
  dryRun?: boolean;
  host?: string;
  task: keyof typeof plans;
}

// Send files separately from the interactive SSH session so sudo can use a TTY.
// Only fixed commands, a checked temporary path and a digest reach the shell.
const stage = (host: string, context: CommandContext, task: string) => {
  const path = join(import.meta.dirname, "../../server/host.py");
  const script = readFileSync(path);
  const digest = createHash("sha256").update(script).digest("hex");
  const upload = spawnSync(
    "ssh",
    [
      "-T",
      host,
      'umask 077; f=$(mktemp /tmp/vitnode.XXXXXXXXXX) && cat > "$f" && echo "$f"',
    ],
    {
      encoding: "utf8",
      env: context.env,
      input: script,
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  const file = upload.status === 0 ? upload.stdout.trim() : "";

  if (!/^\/tmp\/vitnode\.[a-zA-Z0-9]{10}$/.test(file)) {
    throw new RuntimeError("Could not transfer the VitNode controller.");
  }

  return `trap 'rm -f ${file}' EXIT; sudo bash -euc '
    umask 077
    dir=$(mktemp -d)
    trap "rm -rf -- $dir" EXIT
    cd "$dir"
    cp -- ${file} host.py
    echo "${digest}  host.py" | sha256sum --check --status
    python3 -I host.py ${task}'`;
};

export const runServerCommand = async (
  context: CommandContext,
  { dryRun, host, task }: ServerOptions,
): Promise<number> => {
  const target = host ?? (await context.prompter.text("SSH destination"));

  if (!/^(?:\w[\w.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(target)) {
    throw new UserError("Use an SSH alias or user@hostname without options.");
  }

  context.ui.line(`${target} • ${plans[task]}`);
  if (dryRun) return EXIT_CODE.ok;

  const command =
    task === "setup" || task === "update"
      ? stage(target, context, task)
      : `sudo python3 -I /opt/vitnode-server/host.py ${task}`;
  const result = spawnSync("ssh", ["-t", target, command], {
    env: context.env,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    throw new RuntimeError("Server command failed.", {
      hint: "Check SSH, sudo and the server output above.",
    });
  }

  return EXIT_CODE.ok;
};
