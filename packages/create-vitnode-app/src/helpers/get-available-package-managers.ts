import { exec } from "node:child_process";

export type PackageManager = "bun" | "npm" | "pnpm";

export const execShellCommand = async (
  cmd: string,
): Promise<string | undefined> => {
  return await new Promise(resolve => {
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        resolve(undefined);

        return;
      }
      const result = stdout ? stdout : stderr;

      resolve(result.replace(/\s+/g, ""));
    });
  });
};

let available: Promise<Record<PackageManager, string | undefined>> | undefined;

/** The installed package managers and their versions, looked up once per run. */
export const getAvailablePackageManagers = async (): Promise<
  Record<PackageManager, string | undefined>
> => {
  available ??= Promise.all([
    execShellCommand("npm --version"),
    execShellCommand("pnpm --version"),
    execShellCommand("bun --version"),
  ]).then(([npm, pnpm, bun]) => ({ bun, npm, pnpm }));

  return await available;
};

/** The manager that ran `create`, from the user agent it puts in the environment. */
export const invokingPackageManager = (
  userAgent = process.env.npm_config_user_agent,
): PackageManager | undefined =>
  (["bun", "npm", "pnpm"] as const).find(name =>
    userAgent?.startsWith(`${name}/`),
  );
