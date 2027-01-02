import { spawn } from "node:child_process";

export interface RunResult {
  ok: boolean;
  output: string;
}

/** Runs Node in `cwd` and collects what it prints. Never rejects. */
export const runNode = async (
  args: string[],
  cwd: string,
): Promise<RunResult> =>
  new Promise(resolve => {
    const child = spawn(process.execPath, args, {
      cwd,
      env: { ...process.env, NODE_ENV: "development" },
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let output = "";
    const collect = (data: Buffer) => {
      output += data.toString();
    };

    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("close", code => {
      resolve({ ok: code === 0, output });
    });
    child.on("error", error => {
      resolve({ ok: false, output: error.message });
    });
  });
