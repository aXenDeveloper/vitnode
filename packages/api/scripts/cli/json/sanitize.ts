import { homedir } from "node:os";

import type { Env } from "../context";

export interface SanitizeOptions {
  env: Env;
  home?: string;
  /** Absolute project folders. Paths inside one become relative to it. */
  roots?: readonly string[];
}

/** Variables whose value is a secret or leads to one. */
const SECRET_NAME =
  /(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASS|CREDENTIALS?|AUTH|COOKIE|DSN|URL|URI|CONNECTION|WEBHOOK|SALT|SIGNATURE)(?:_|$)/i;

/** Short values (`1`, `true`, `test`) would redact ordinary words. */
const MIN_SECRET_LENGTH = 8;

const escapeRegExp = (value: string) =>
  value.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

const secretValues = (env: Env): (readonly [string, string])[] =>
  Object.entries(env)
    .flatMap(([name, value]) =>
      value !== undefined &&
      value.length >= MIN_SECRET_LENGTH &&
      SECRET_NAME.test(name)
        ? [[name, value] as const]
        : [],
    )
    // The longest first, so a value inside another one cannot split it.
    .sort(([, a], [, b]) => b.length - a.length);

/** `scheme://user:pass@host/...` - the whole URL goes, host included. */
const CREDENTIAL_URL = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/?#"'`]*@[^\s"'`<>)\]]*/gi;
/** Database URLs name where the data lives, with or without a password. */
const DATABASE_URL =
  /\b(?:postgres(?:ql)?|mysql|mariadb|mssql|sqlserver|mongodb(?:\+srv)?|rediss?|libsql):\/\/[^\s"'`<>)\]]*/gi;
const URL_QUERY = /(\bhttps?:\/\/[^\s?#"'`<>]+)[?#][^\s"'`<>)\]]+/gi;
const HEADER =
  /\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key)(["']?\s*[:=]\s*)[^\r\n]+/gi;
const BEARER = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const ASSIGNMENT =
  /\b((?:[A-Za-z0-9]+[_-])*(?:password|passwd|secret|token|api[_-]?key|access[_-]?key))(["']?\s*=\s*|["']\s*:\s*)(?:"[^"]*"|'[^']*'|[^\s,;}&]+)/gi;
/** `connect ECONNREFUSED 127.0.0.1:5432` says where the service runs. */
const NETWORK_ADDRESS =
  /\b(ECONN[A-Z]+|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|EAI_AGAIN)\s+[^\s,;)]+/g;
const HOME_FOLDER =
  /(?:\/(?:home|Users)\/[^/\s"'`:]+|\b[A-Za-z]:[\\/]Users[\\/][^\\/\s"'`:]+)/g;

/**
 * Removes what a `--json` run must never print: credentials, database
 * locations, values of secret environment variables, request headers and
 * absolute local paths.
 *
 * Commands already choose which fields they return. This is the second line:
 * it runs over every string of the result, and over `--verbose` diagnostics,
 * because an error message may quote anything.
 */
export const createSanitizer = ({
  env,
  home = homedir(),
  roots = [],
}: SanitizeOptions) => {
  const secrets = secretValues(env);
  const variantsOf = (folder: string) => [
    ...new Set([folder, folder.replaceAll("/", "\\")]),
  ];
  const projectPaths = [...new Set(roots)]
    .filter(folder => folder.length > 1)
    .sort((a, b) => b.length - a.length)
    .flatMap(variantsOf)
    .map(
      folder =>
        new RegExp(
          `(?:file://)?${escapeRegExp(folder)}(?:([\\\\/])(?=[^\\s"'\`])|(?![\\w.-]))`,
          "g",
        ),
    );
  const homePaths = (home.length > 1 ? variantsOf(home) : []).map(
    folder => new RegExp(`(?:file://)?${escapeRegExp(folder)}(?![\\w.-])`, "g"),
  );

  const text = (value: string): string => {
    let result = value;
    for (const [name, secret] of secrets) {
      result = result.replaceAll(secret, `[redacted:${name}]`);
    }
    result = result
      .replaceAll(CREDENTIAL_URL, "[redacted-url]")
      .replaceAll(DATABASE_URL, "[redacted-url]")
      .replaceAll(URL_QUERY, "$1")
      .replaceAll(HEADER, "$1$2[redacted]")
      .replaceAll(BEARER, "$1 [redacted]")
      .replaceAll(ASSIGNMENT, "$1$2[redacted]")
      .replaceAll(NETWORK_ADDRESS, "$1 [redacted]");
    for (const path of projectPaths) {
      result = result.replaceAll(path, (_match, separator?: string) =>
        separator === undefined ? "." : "",
      );
    }
    for (const path of homePaths) result = result.replaceAll(path, "~");

    return result.replaceAll(HOME_FOLDER, "~");
  };

  const deep = (value: unknown): unknown => {
    if (typeof value === "string") return text(value);
    if (Array.isArray(value)) return value.map(deep);
    if (typeof value !== "object" || value === null) return value;

    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, deep(entry)]),
    );
  };

  return { deep, text };
};

export type Sanitizer = ReturnType<typeof createSanitizer>;
