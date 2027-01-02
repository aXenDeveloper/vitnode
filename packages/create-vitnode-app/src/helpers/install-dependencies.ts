import consoleColor from "picocolors";

import type { CreateCliReturn } from "../questions.js";
import type { Progress } from "./progress.js";

import { getOnline } from "./is-online.js";
import { spawnCommand } from "./spawn-command.js";

function printInstallErrorSuggestions(stderr: string) {
  if (stderr.includes("ENOTFOUND") || stderr.includes("network")) {
    console.error(
      consoleColor.yellow(
        "💡 Couldn’t reach the network. Check your internet connection and try again.",
      ),
    );
  } else if (
    stderr.includes("EACCES") ||
    stderr.includes("permission denied")
  ) {
    console.error(
      consoleColor.yellow(
        "💡 You don’t have permission to write here. Check the folder permissions and try again.",
      ),
    );
  } else if (stderr.includes("ENOSPC")) {
    console.error(
      consoleColor.yellow(
        "💡 The disk is full. Free up some space and try again.",
      ),
    );
  } else if (stderr.includes("ERR_PNPM_PEER_DEP_ISSUES")) {
    console.error(
      consoleColor.yellow(
        "💡 Some peer dependencies conflict. Fix their versions in package.json, or install with --force.",
      ),
    );
  }
}

const INSTALL_MESSAGE = "Installing dependencies...";

/** npm's audit and funding requests slow the install down and change nothing. */
const installArgs = (packageManager: string, isOnline: boolean): string[] => [
  "install",
  ...(packageManager === "npm" ? ["--no-audit", "--no-fund"] : []),
  ...(isOnline ? [] : ["--offline"]),
];

/** Installs the dependencies of the project in `cwd`. */
export const installDependencies = async ({
  packageManager: pm,
  cwd,
  progress,
}: Pick<CreateCliReturn, "packageManager"> & {
  cwd?: string;
  progress: Progress;
}) => {
  progress.phase(INSTALL_MESSAGE);

  const packageManager = pm.split("@")[0];
  const isOnline = await getOnline();
  if (!isOnline) {
    progress.interrupt(() => {
      console.log(
        consoleColor.yellow(
          "You’re offline, so packages come from the local cache.",
        ),
      );
    });
  }
  const args = installArgs(packageManager, isOnline);

  return new Promise<void>((resolve, reject) => {
    let stdout = "";
    let stderr = "";

    const child = spawnCommand(packageManager, args, {
      stdio: "pipe",
      cwd,
      env: {
        ...process.env,
        ADBLOCK: "1",
        // we set NODE_ENV to development as pnpm skips dev
        // dependencies when production
        NODE_ENV: "development",
        DISABLE_OPENCOLLECTIVE: "1",
      },
    });

    child.stdout?.on("data", (data: Buffer) => {
      stdout += data.toString();
    });

    child.stderr?.on("data", (data: Buffer) => {
      stderr += data.toString();
    });

    child.on("close", code => {
      if (code !== 0) {
        progress.pause();
        console.error(
          consoleColor.red(
            `\n❌ Couldn’t install the dependencies (exit code ${code})`,
          ),
        );

        if (stderr) {
          console.error(consoleColor.red("Error output:"));
          console.error(stderr);
        }

        if (stdout) {
          console.log(consoleColor.yellow("Standard output:"));
          console.log(stdout);
        }

        printInstallErrorSuggestions(stderr);

        reject(
          new Error(
            `Couldn’t install the dependencies with ${packageManager} (exit code ${code})\n${stderr || stdout}`,
          ),
        );

        return;
      }

      resolve();
    });

    child.on("error", error => {
      progress.pause();
      console.error(
        consoleColor.red(`❌ Couldn’t start ${packageManager}:`),
        error.message,
      );
      reject(new Error(`Couldn’t start ${packageManager}: ${error.message}`));
    });
  });
};
