import { existsSync, readdirSync } from "node:fs";
import { delimiter, join } from "node:path";

import type { Env } from "../context";

/** Where Playwright puts a browser inside `chromium-<revision>`. */
const PLAYWRIGHT_EXECUTABLES = [
  "chrome-linux64/chrome",
  "chrome-linux/chrome",
  "chrome-linux-arm64/chrome",
  "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
  "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium",
  "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
  "chrome-win64/chrome.exe",
  "chrome-win/chrome.exe",
  "chrome-headless-shell-linux64/chrome-headless-shell",
  "chrome-headless-shell-mac-arm64/chrome-headless-shell",
  "chrome-headless-shell-mac-x64/chrome-headless-shell",
  "chrome-headless-shell-win64/chrome-headless-shell.exe",
  "chrome-linux/headless_shell",
  "chrome-mac/headless_shell",
  "chrome-win/headless_shell.exe",
];

const LINUX_COMMANDS = [
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "microsoft-edge",
  "microsoft-edge-stable",
];

const MAC_APPS = ["Google Chrome", "Chromium", "Microsoft Edge"];

const WINDOWS_PATHS = [
  "Google/Chrome/Application/chrome.exe",
  "Chromium/Application/chrome.exe",
  "Microsoft/Edge/Application/msedge.exe",
];

const list = (folder: string): string[] => {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
};

const playwrightFolders = (env: Env, platform: NodeJS.Platform): string[] => {
  const home = env.HOME ?? env.USERPROFILE ?? "";
  const cache =
    platform === "darwin"
      ? join(home, "Library", "Caches")
      : platform === "win32"
        ? (env.LOCALAPPDATA ?? join(home, "AppData", "Local"))
        : (env.XDG_CACHE_HOME ?? join(home, ".cache"));

  return [
    env.PLAYWRIGHT_BROWSERS_PATH,
    join(cache, "ms-playwright"),
    "/opt/pw-browsers",
    "/ms-playwright",
  ].filter(folder => folder !== undefined && folder.length > 1) as string[];
};

const revision = (name: string): number => Number(name.split("-").at(-1));

/** The Chromium builds in a Playwright folder, newest first, full ones first. */
const playwrightBrowsers = (folder: string): string[] =>
  list(folder)
    .filter(name => /^chromium(?:_headless_shell)?-\d+$/.test(name))
    .sort(
      (a, b) =>
        Number(a.includes("headless")) - Number(b.includes("headless")) ||
        revision(b) - revision(a),
    )
    .flatMap(name =>
      PLAYWRIGHT_EXECUTABLES.map(file => join(folder, name, file)),
    );

const systemBrowsers = (env: Env, platform: NodeJS.Platform): string[] => {
  if (platform === "darwin") {
    return MAC_APPS.flatMap(name =>
      ["/Applications", join(env.HOME ?? "", "Applications")].map(folder =>
        join(folder, `${name}.app`, "Contents", "MacOS", name),
      ),
    );
  }
  if (platform === "win32") {
    return [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA]
      .filter(folder => folder !== undefined)
      .flatMap(folder => WINDOWS_PATHS.map(path => join(folder, path)));
  }

  return [...(env.PATH ?? "").split(delimiter), "/usr/bin", "/snap/bin"]
    .filter(folder => folder !== "")
    .flatMap(folder => LINUX_COMMANDS.map(command => join(folder, command)));
};

/**
 * The Chromium-based browsers on this computer, best first: one named in the
 * environment, one Playwright installed, one from the system.
 */
export const findBrowsers = (
  env: Env,
  platform: NodeJS.Platform,
  exists: (path: string) => boolean = existsSync,
): string[] => [
  ...new Set(
    [
      env.CHROME_PATH,
      env.PUPPETEER_EXECUTABLE_PATH,
      ...playwrightFolders(env, platform).flatMap(playwrightBrowsers),
      ...systemBrowsers(env, platform),
    ].filter(
      (path): path is string =>
        path !== undefined && path !== "" && exists(path),
    ),
  ),
];
