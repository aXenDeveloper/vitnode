import { parse } from "yaml";

import type { Env } from "../context";

import { defaultEmail } from "../../../src/setup/default-email";
import { errorMessage, UserError } from "../errors";

export const SITE_FILE = "site.yaml";

export interface SiteAccount {
  email: string;
  name: string;
  password: string;
  /** Every account the file lists, when this one is not among them. */
  suggestions: string[];
}

type Yaml = Record<string, unknown>;

const isRecord = (value: unknown): value is Yaml =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" || typeof value === "number"
    ? String(value).trim() || undefined
    : undefined;

const same = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

interface ListedAccount {
  email: string;
  name: string;
  password: string | undefined;
}

const listAccounts = (file: Yaml): ListedAccount[] => {
  const shared = textOf(file.password);
  const admin = isRecord(file.admin) ? file.admin : {};
  const members = Array.isArray(file.members)
    ? (file.members as unknown[])
    : [];
  const moderators = isRecord(file.moderators)
    ? Object.values(file.moderators).flatMap((role): unknown[] => {
        const names = isRecord(role) ? role.members : role;

        return Array.isArray(names) ? (names as unknown[]) : [names];
      })
    : [];

  const accounts: ListedAccount[] = [];
  const add = (entry: unknown, fallback?: string) => {
    const fields = isRecord(entry) ? entry : { name: entry };
    const name = textOf(fields.name);
    if (name === undefined) return;
    const email = textOf(fields.email) ?? defaultEmail(name);
    if (email === null || accounts.some(known => same(known.name, name))) {
      return;
    }
    accounts.push({
      email,
      name,
      password: textOf(fields.password) ?? fallback,
    });
  };

  add({ ...admin, name: admin.name ?? "Admin" });
  members.forEach(entry => {
    add(entry, shared);
  });
  moderators.forEach(entry => {
    add(entry, shared);
  });

  return accounts;
};

/** A password as `vitnode setup` reads it: `${NAME}` is an environment variable. */
const resolvePassword = (value: string, env: Env): string => {
  const variable = /^\$\{(\w+)\}$/.exec(value)?.[1];
  if (variable === undefined) return value;
  const actual = env[variable];
  if (actual === undefined || actual === "") {
    throw new UserError(
      `The password in ${SITE_FILE} reads the environment variable ${variable}, which is not set.`,
      { hint: `Add ${variable} to .env.` },
    );
  }

  return actual;
};

/** Every name somebody writes or reacts under, in the order of the file. */
const namesIn = (value: unknown, key = ""): string[] => {
  if (Array.isArray(value)) {
    return (value as unknown[]).flatMap(item => {
      if (key === "comments" && typeof item === "string") {
        return /^([^:\n]{1,60}): /.exec(item)?.[1] ?? [];
      }
      if (["comments", "reactions"].includes(key) && isRecord(item)) {
        const [name] = Object.keys(item);
        if (Object.keys(item).length === 1 && name !== "by") return [name];
      }

      return key === "reactions" && typeof item === "string"
        ? [item]
        : namesIn(item);
    });
  }
  if (!isRecord(value)) return [];

  return Object.entries(value).flatMap(([name, item]) =>
    name === "by" ? (textOf(item) ?? []) : namesIn(item, name),
  );
};

export interface SampleAccounts {
  admin: null | SiteAccount;
  /** An ordinary member, or a moderator when the file has no other. */
  member: null | SiteAccount;
}

/** The accounts a check signs in with when nobody named one. */
export const findSampleAccounts = (
  source: string,
  env: Env,
  /** Who wrote the starting rows of the app's features. */
  authors: readonly string[] = [],
): SampleAccounts => {
  let file: unknown;
  try {
    file = parse(source, { logLevel: "silent" });
  } catch {
    return { admin: null, member: null };
  }
  if (!isRecord(file)) return { admin: null, member: null };
  const { admin, moderators, ...content } = file;
  const adminName =
    (isRecord(admin) ? textOf(admin.name) : undefined) ?? "Admin";
  // Without the administrator, who comes first even where there is none.
  const listed = (part: Yaml) =>
    listAccounts(part)
      .slice(1)
      .map(({ name }) => name);
  const staff = [adminName, ...listed({ moderators })];
  const members = [
    ...listed({ members: content.members }),
    ...namesIn(content),
    ...authors,
  ].filter(name => !staff.some(other => same(other, name)));
  const open = (names: readonly string[]): null | SiteAccount => {
    for (const name of names) {
      try {
        return findAccount(source, name, env);
      } catch {
        // No password for this one: try the next.
      }
    }

    return null;
  };

  return {
    admin: isRecord(admin) ? open([adminName]) : null,
    member: open([...members, ...staff.slice(1)]),
  };
};

/**
 * The account `who` names in the setup file, by email or name. Members who only
 * appear as authors are not listed there, so an unknown address is tried with
 * the members' shared password.
 */
export const findAccount = (
  source: string,
  who: string,
  env: Env,
): SiteAccount => {
  let file: unknown;
  try {
    file = parse(source, { logLevel: "silent" });
  } catch (error) {
    throw new UserError(
      `${SITE_FILE} can't be read: ${errorMessage(error).split("\n")[0]}`,
    );
  }
  const contents = isRecord(file) ? file : {};
  const accounts = listAccounts(contents);
  const account = accounts.find(
    ({ email, name }) => same(email, who) || same(name, who),
  );
  const email =
    account?.email ?? (who.includes("@") ? who.trim() : defaultEmail(who));
  const password = account ? account.password : textOf(contents.password);
  if (email === null || password === undefined) {
    throw new UserError(`${SITE_FILE} has no password for ${who}.`, {
      hint: `Accounts in the file: ${accounts.map(item => item.email).join(", ") || "none"}.`,
    });
  }

  return {
    email,
    name: account?.name ?? who,
    password: resolvePassword(password, env),
    suggestions: account ? [] : accounts.map(item => item.email),
  };
};
