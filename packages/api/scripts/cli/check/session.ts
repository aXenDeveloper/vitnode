import { readFileSync, writeFileSync } from "node:fs";

import type { SiteAccount } from "./accounts";

import { RuntimeError } from "../errors";
import { SITE_FILE } from "./accounts";

const SIGN_IN_PAUSE_MS = 2000;
const CORE_API = "/api/@vitnode/core";

export interface SessionCookie {
  name: string;
  secure: boolean;
  value: string;
}

/** The cookies a browser would hold for the app. */
export class CookieJar {
  constructor(cookies: readonly SessionCookie[] = []) {
    cookies.forEach(cookie => this.cookies.set(cookie.name, cookie));
  }
  private readonly cookies = new Map<string, SessionCookie>();

  get header(): string {
    return this.list()
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
  }

  list(): SessionCookie[] {
    return [...this.cookies.values()];
  }

  store(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = line.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      const has = (pattern: RegExp) =>
        attributes.some(attribute => pattern.test(attribute));
      if (value === "" || has(/^\s*max-age=0\s*$/i)) this.cookies.delete(name);
      else
        this.cookies.set(name, { name, secure: has(/^\s*secure\s*$/i), value });
    }
  }
}

export interface Session {
  /** Whether the account also has an AdminCP session. */
  admin: boolean;
  jar: CookieJar;
}

/** The cookies of every account used so far, by email. */
type StoredSessions = Record<string, SessionCookie[]>;

const readSessions = (file: string): StoredSessions => {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as StoredSessions;
  } catch {
    return {};
  }
};

const writeSessions = (file: string, sessions: StoredSessions): void => {
  writeFileSync(file, JSON.stringify(sessions), { mode: 0o600 });
};

interface ApiAddress {
  api: URL;
  /** The web app's origin, which the API accepts forms from. */
  origin: string;
}

const callCore = async (
  { api, origin }: ApiAddress,
  jar: CookieJar,
  path: string,
  method: string,
  body?: object,
): Promise<Response> => {
  const response = await fetch(new URL(`${CORE_API}${path}`, api), {
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      Cookie: jar.header,
      Origin: origin,
      "User-Agent": "vitnode-check",
    },
    method,
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
  });
  jar.store(response);

  return response;
};

const refusalOf = async (
  response: Response,
  { email }: SiteAccount,
): Promise<string> => {
  const answer = (await response.json().catch(() => null)) as null | {
    error?: string;
  };
  if (response.status === 401) {
    return `${email} signs in with a second factor, which vitnode check can't answer. Use an account without one.`;
  }
  if (response.status === 429) {
    return "Too many sign-ins. Wait a minute and run the check again.";
  }
  if (answer?.error === "email_not_verified") {
    return `${email} has to confirm the email address first.`;
  }
  if (answer?.error === "account_on_hold") return `${email} is on hold.`;
  if (response.status === 403) {
    return `The site refuses ${email} with the password in ${SITE_FILE}. Run vitnode setup if the account is not on the site yet.`;
  }

  return `Signing in as ${email} answered ${String(response.status)}.`;
};

const isSignedIn = async (
  address: ApiAddress,
  jar: CookieJar,
  path: string,
): Promise<boolean> => {
  if (jar.list().length === 0) return false;
  const response = await callCore(address, jar, path, "GET");
  if (!response.ok) return false;
  const { user } = (await response.json()) as { user: null | object };

  return user !== null;
};

/**
 * Signs in the way the site's own forms do, with the same checks. The AdminCP
 * has its own sign-in, which only works for administrators. A session of an
 * earlier check is used again while it lasts: sign-ins are limited per minute,
 * and each new one alerts the member.
 */
export const openSession = async ({
  account,
  file,
  wantsAdmin,
  ...address
}: ApiAddress & {
  account: SiteAccount;
  /** Where sessions are kept between checks. Only the owner can read it. */
  file: string;
  wantsAdmin: boolean;
}): Promise<Session> => {
  const sessions = readSessions(file);
  const jar = new CookieJar(sessions[account.email]);
  const send = async (isAdmin: boolean) =>
    callCore(address, jar, "/users/sign_in", "POST", {
      email: account.email,
      ...(isAdmin ? { isAdmin } : {}),
      password: account.password,
    });
  const signIn = async (isAdmin: boolean) => {
    const response = await send(isAdmin);
    // The same answer as for a wrong password: a sign-in that overlaps another
    // change of the account, or the pause after a few wrong ones.
    if (response.status !== 403 || (await response.clone().text()) !== "") {
      return response;
    }
    await new Promise(resolve => setTimeout(resolve, SIGN_IN_PAUSE_MS));

    return send(isAdmin);
  };

  if (!(await isSignedIn(address, jar, "/users/session"))) {
    const response = await signIn(false);
    if (!response.ok) {
      throw new RuntimeError(await refusalOf(response, account), {
        code: "check.sign_in_failed",
        ...(account.suggestions.length > 0
          ? {
              hint: `Accounts in ${SITE_FILE}: ${account.suggestions.join(", ")}.`,
            }
          : {}),
      });
    }
  }
  const admin =
    wantsAdmin &&
    ((await isSignedIn(address, jar, "/admin/session")) ||
      (await signIn(true)).ok);
  writeSessions(file, { ...sessions, [account.email]: jar.list() });

  return { admin, jar };
};

/** Signs every account out. Only the cookie that names this device is kept. */
export const closeSessions = async (
  file: string,
  address: ApiAddress,
): Promise<void> => {
  const sessions = Object.entries(readSessions(file)).map(
    ([email, cookies]) => [email, new CookieJar(cookies)] as const,
  );
  for (const [, jar] of sessions) {
    await callCore(address, jar, "/users/sign_out", "DELETE", {
      isAdmin: true,
    });
    await callCore(address, jar, "/users/sign_out", "DELETE", {});
  }
  if (sessions.length > 0) {
    writeSessions(
      file,
      Object.fromEntries(sessions.map(([email, jar]) => [email, jar.list()])),
    );
  }
};
