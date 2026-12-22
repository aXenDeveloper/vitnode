import type { SpinnerResult } from "@clack/prompts";

import consoleColor from "picocolors";

import type { CreateCliReturn } from "../questions.js";

import { getOnline } from "./is-online.js";
import { spawnCommand } from "./spawn-command.js";

function printInstallErrorSuggestions(
  stderr: string,
  color: typeof consoleColor,
) {
  if (stderr.includes("ENOTFOUND") || stderr.includes("network")) {
    console.error(
      color.yellow(
        "💡 Couldn’t reach the network. Check your internet connection and try again.",
      ),
    );
  } else if (
    stderr.includes("EACCES") ||
    stderr.includes("permission denied")
  ) {
    console.error(
      color.yellow(
        "💡 You don’t have permission to write here. Check the folder permissions and try again.",
      ),
    );
  } else if (stderr.includes("ENOSPC")) {
    console.error(
      color.yellow("💡 The disk is full. Free up some space and try again."),
    );
  } else if (stderr.includes("ERR_PNPM_PEER_DEP_ISSUES")) {
    console.error(
      color.yellow(
        "💡 Some peer dependencies conflict. Fix their versions in package.json, or install with --force.",
      ),
    );
  }
}

const INSTALL_MESSAGE = "Installing dependencies...";

/**
 * Installs the dependencies of the project in `cwd`.
 *
 * It takes the caller's running spinner because a clack spinner owns its
 * terminal line: anything printed while it spins lands on that line. So the
 * spinner is cleared before this prints - and started again when the install
 * goes on, left stopped when the install failed and the CLI is about to exit.
 */
export const installDependencies = async ({
  packageManager: pm,
  cwd,
  spinner,
}: Pick<CreateCliReturn, "packageManager"> & {
  cwd?: string;
  spinner: SpinnerResult;
}) => {
  spinner.message(INSTALL_MESSAGE);

  const packageManager = pm.split("@")[0];
  const isOnline = await getOnline();
  const args: string[] = ["install"];

  if (!isOnline) {
    spinner.clear();
    console.log(
      consoleColor.yellow(
        "You’re offline, so packages come from the local cache.",
      ),
    );
    spinner.start(INSTALL_MESSAGE);
    args.push("--offline");
  }

  /**
   * Return a Promise that resolves once the installation is finished.
   */
  return new Promise<void>((resolve, reject) => {
    let stdout = "";
    let stderr = "";

    /**
     * Spawn the installation process.
     */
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
      const output = data.toString();
      stdout += output;
    });

    child.stderr?.on("data", (data: Buffer) => {
      const output = data.toString();
      stderr += output;
    });

    child.on("close", code => {
      if (code !== 0) {
        spinner.clear();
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

        printInstallErrorSuggestions(stderr, consoleColor);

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
      spinner.clear();
      console.error(
        consoleColor.red(`❌ Couldn’t start ${packageManager}:`),
        error.message,
      );
      reject(new Error(`Couldn’t start ${packageManager}: ${error.message}`));
    });
  });
};
