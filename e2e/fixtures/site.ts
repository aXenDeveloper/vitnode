import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
} from "@playwright/test";

import { readRunFile } from "../run-file.ts";

export const CORE = "/api/@vitnode/core";
export const BLOG = "/api/@vitnode/blog";
export const FORUM = "/api/@vitnode/forum";

export interface Mail {
  html: string;
  subject: string;
  text: string;
  to: string[];
}

/** One browser or script with cookies and an address of its own. */
export interface ApiClient {
  context: APIRequestContext;
  /** Sends JSON and returns the JSON answer. Any other status fails. */
  send: <T = unknown>(
    method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT",
    path: string,
    body?: unknown,
  ) => Promise<T>;
  /** The status alone, for what has to be refused. */
  status: (
    method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT",
    path: string,
    body?: unknown,
  ) => Promise<number>;
}

export interface Account {
  /** Signed in to the site, not to the AdminCP. */
  api: ApiClient;
  email: string;
  id: number;
  name: string;
  password: string;
}

const { host } = readRunFile();
let addresses = 0;

/** An address from a documentation range, different for every visitor. */
export const nextAddress = (): string => {
  addresses += 1;

  return `198.51.${String(100 + (process.pid % 100))}.${String((addresses % 250) + 1)}`;
};

const control = async <T>(path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`${host.url}/${path}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { authorization: `Bearer ${host.token}` },
    method: "POST",
  });
  const answer = (await response.json()) as T & {
    details?: string[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      `Prerequisite failed (${path.replace(/^[^/]+\//, "")}): ${[answer.error, ...(answer.details ?? [])].join("\n")}`,
    );
  }

  return answer;
};

/** The links of a message, as a reader could click them. */
export const linksOf = (mail: Mail): string[] =>
  [...mail.html.matchAll(/href="([^"]+)"/g)].map(([, url]) =>
    url.replaceAll("&amp;", "&"),
  );

export class Site {
  readonly id: string;
  readonly origin: string;
  readonly #clients: APIRequestContext[] = [];

  private constructor(id: string, origin: string) {
    this.id = id;
    this.origin = origin;
  }

  /** A site nobody used: migrated, seeded with defaults and without members. */
  static async create(): Promise<Site> {
    const { id, origin } = await control<{ id: string; origin: string }>(
      "sites",
    );

    return new Site(id, origin);
  }

  async remove(): Promise<void> {
    await Promise.all(this.#clients.map(async client => client.dispose()));
    await control(`${this.id}/remove`);
  }

  /** An anonymous API client. */
  async guest(): Promise<ApiClient> {
    const context = await playwrightRequest.newContext({
      baseURL: this.origin,
      extraHTTPHeaders: {
        origin: this.origin,
        "x-forwarded-for": nextAddress(),
      },
    });
    this.#clients.push(context);
    const fetchJson = async (method: string, path: string, body?: unknown) =>
      context.fetch(path, {
        method,
        ...(body === undefined ? {} : { data: body }),
      });

    return {
      context,
      send: async <T>(method: string, path: string, body?: unknown) => {
        const response = await fetchJson(method, path, body);
        const text = await response.text();
        if (!response.ok()) {
          throw new Error(
            `Prerequisite failed: ${method} ${path} -> ${String(response.status())} ${text.slice(0, 300)}`,
          );
        }

        return (
          text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text
        ) as T;
      },
      status: async (method, path, body) =>
        (await fetchJson(method, path, body)).status(),
    };
  }

  /**
   * Registers through the public API and confirms the emailed link. The first
   * account of a site becomes its administrator, as for any customer.
   */
  async register(name: string): Promise<Account> {
    const email = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@members.test`;
    const password = `Synthetic-${name.replace(/\W/g, "")}-1!`;
    const api = await this.guest();
    const { emailVerified, id } = await api.send<{
      emailVerified: boolean;
      id: number;
    }>("POST", `${CORE}/users/sign_up`, { email, name, password });
    if (!emailVerified) {
      const [link] = linksOf(await this.mailTo(email)).filter(url =>
        url.includes("token"),
      );
      const { searchParams } = new URL(link);
      await api.send("POST", `${CORE}/users/verify-email`, {
        ...Object.fromEntries(searchParams),
      });
    }
    await api.send("POST", `${CORE}/users/sign_in`, { email, password });

    return { api, email, id, name, password };
  }

  /** A client signed in to the AdminCP as well as to the site. */
  async staff({ email, password }: Account): Promise<ApiClient> {
    const api = await this.guest();
    await api.send("POST", `${CORE}/users/sign_in`, { email, password });
    await api.send("POST", `${CORE}/users/sign_in`, {
      email,
      isAdmin: true,
      password,
    });

    return api;
  }

  /** Everything the site emailed to one address so far. */
  async mailbox(address: string): Promise<Mail[]> {
    const mails = await control<Mail[]>(`${this.id}/mail`);

    return mails.filter(({ to }) => to.includes(address.toLowerCase()));
  }

  /** Waits for the newest message to an address, optionally by subject. */
  async mailTo(address: string, subject: RegExp = /./): Promise<Mail> {
    let found: Mail | undefined;
    await expect
      .poll(
        async () => {
          found = (await this.mailbox(address)).findLast(mail =>
            subject.test(mail.subject),
          );

          return found !== undefined;
        },
        { message: `no email to ${address} with subject ${String(subject)}` },
      )
      .toBe(true);

    return found as Mail;
  }

  /** Makes the mail relay refuse the next messages of this site. */
  async refuseMail(count: number): Promise<void> {
    await control(`${this.id}/refuse-mail`, { count });
  }

  /**
   * Runs one scheduler tick. Naming jobs makes them due first, instead of
   * waiting for their minute: the API counts from a job's last run, and runs
   * it once a minute at most.
   */
  async tick(...jobs: string[]): Promise<void> {
    if (jobs.some(name => !/^[\w-]+$/.test(name))) {
      throw new Error(`Not a cron job name: ${jobs.join(", ")}`);
    }
    if (jobs.length > 0) {
      const due = await this.sql(
        `update core_cron set "lastRun" = now() - interval '400 days', "nextRun" = now() - interval '1 minute' where name in (${jobs.map(name => `'${name}'`).join(", ")}) returning name`,
      );
      expect(
        due.length,
        `cron jobs named ${jobs.join(", ")}`,
      ).toBeGreaterThanOrEqual(jobs.length);
    }
    const { status, text } = await control<{ status: number; text: string }>(
      `${this.id}/cron`,
    );
    expect(status, `the scheduler answered ${text}`).toBe(200);
  }

  /**
   * Reads stored facts, or sets up a moment in time no interface can reach.
   * Never a shortcut for the behaviour a journey is about.
   */
  async sql(statement: string): Promise<string[][]> {
    return control(`${this.id}/query`, { sql: statement });
  }

  /** Stops the server and starts it again on the same data. */
  async restart(): Promise<void> {
    await control(`${this.id}/restart`);
  }

  async log(): Promise<string> {
    return (await control<{ tail: string }>(`${this.id}/log`)).tail;
  }
}
