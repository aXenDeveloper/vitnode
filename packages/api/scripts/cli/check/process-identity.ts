import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/**
 * When the process with this id started, in whatever form the system tells it,
 * or `null` when it is gone. Ids are reused, so an id alone does not say that a
 * process is still the one somebody started.
 */
export const processStart = (
  pid: number,
  platform: NodeJS.Platform,
): null | string => {
  try {
    if (platform === "linux") {
      const stat = readFileSync(`/proc/${String(pid)}/stat`, "utf8");
      // The name in parentheses may hold spaces: fields count from behind it.
      const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");

      // A zombie has ended, and waits for a parent that may never collect it.
      return fields[0] === "Z" ? null : (fields[19] ?? null);
    }
    const [command, args]: [string, string[]] =
      platform === "win32"
        ? [
            "powershell",
            [
              "-NoProfile",
              "-Command",
              `(Get-Process -Id ${String(pid)} -ErrorAction Stop).StartTime.Ticks`,
            ],
          ]
        : ["ps", ["-p", String(pid), "-o", "lstart="]];
    const answer = execFileSync(command, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    }).trim();

    return answer === "" ? null : answer;
  } catch {
    return null;
  }
};
