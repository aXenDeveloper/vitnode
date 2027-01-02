import { existsSync, readFileSync } from "node:fs";

import type { PackageJSON } from "./packages-json.js";

/** This package's own file, from the sources (tests) or the build in `dist`. */
const packageJsonUrl = (
  ["../../package.json", "../../../package.json"] as const
)
  .map(path => new URL(path, import.meta.url))
  .find(url => existsSync(url));

if (packageJsonUrl === undefined) {
  throw new Error("The package.json of create-vitnode-app is missing.");
}

export const packageJson: PackageJSON = JSON.parse(
  readFileSync(packageJsonUrl, "utf-8"),
);
