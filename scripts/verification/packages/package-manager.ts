export type PackageManager = "bun" | "npm" | "pnpm";

/** The customer's plain install: no flag a guide does not mention. */
export const installArgs = (_manager: PackageManager): string[] => ["install"];

export const LOCKFILES: Record<PackageManager, string> = {
  bun: "bun.lock",
  npm: "package-lock.json",
  pnpm: "pnpm-lock.yaml",
};
