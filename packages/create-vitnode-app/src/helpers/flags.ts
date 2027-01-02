import { InvalidArgumentError } from "commander";
import { statSync } from "node:fs";
import { resolve } from "node:path";

/** `--install`, `--no-install` or the older `--skip-install`; `undefined` when not given. */
export const installOption = (options: {
  install?: boolean;
  skipInstall?: boolean;
}): boolean | undefined => (options.skipInstall ? false : options.install);

/** `--git`, `--no-git` or the older `--skip-git`; `undefined` when not given. */
export const gitOption = (options: {
  git?: boolean;
  skipGit?: boolean;
}): boolean | undefined => (options.skipGit ? false : options.git);

export const parseText = (value: string): string => {
  const text = value.replace(/\s+/g, " ").trim();
  if (text === "") throw new InvalidArgumentError("It can’t be empty.");

  return text;
};

/** Checked before anything is created: a typo here would cost a whole setup. */
export const parseSetupFile = (value: string): string => {
  const file = resolve(value);
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new InvalidArgumentError(`There is no file ${file}.`);
  }

  return file;
};

export const parsePort = (value: string): number => {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new InvalidArgumentError("Use a whole number between 1 and 65535.");
  }

  return port;
};

export const parseDatabaseUrl = (value: string): string => {
  const url = URL.parse(value);
  if (
    !url ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    /\s/.test(value)
  ) {
    throw new InvalidArgumentError(
      "Use a PostgreSQL URL such as postgresql://user:password@localhost:5432/name.",
    );
  }

  return value;
};

/**
 * A CSS color written into `styles.css` as it is, so only the characters a
 * color uses are let through.
 */
export const parseColor = (value: string): string => {
  const color = value.trim();
  if (
    !/^(#(?:[\da-f]{3}|[\da-f]{6})|(?:rgb|hsl|oklch|oklab|lch|lab|hwb)a?\([\da-z\s.,%/+-]+\))$/i.test(
      color,
    )
  ) {
    throw new InvalidArgumentError(
      'Use a CSS color such as "#b45309" or "oklch(0.55 0.16 50)".',
    );
  }

  return color;
};

/** An IANA time zone, such as `Europe/London`. */
export const parseTimeZone = (value: string): string => {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions()
      .timeZone;
  } catch {
    throw new InvalidArgumentError(
      'Use a time zone such as "Europe/London" or "America/New_York".',
    );
  }
};

/** `--plugins blog forum`, `--plugins blog,forum` or the option repeated. */
export const parseList =
  <T extends string>(choices: readonly T[]) =>
  (value: string, previous?: T[]): T[] => {
    const names = value.split(",").filter(name => name !== "");
    const unknown = names.find(
      name => !(choices as readonly string[]).includes(name),
    );
    if (unknown !== undefined || names.length === 0) {
      throw new InvalidArgumentError(
        `Allowed choices are ${choices.join(", ")}.`,
      );
    }

    return [...new Set([...(previous ?? []), ...(names as T[])])];
  };
