import type { ExecutionContext } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";

import type { EmailApiPlugin } from "@/models/email";
import type { StorageApiPlugin } from "@/models/storage";
import type { VitNodeApiConfig } from "@/vitnode.config";

import { VitNodeAPI } from "@/config";
import { CONFIG } from "@/lib/config";

import type { TrialAnswer } from "./findings";

/** Emails the trial would have sent: the newest text by address. */
export type TrialMailbox = Map<string, string>;

const mailboxAdapter = (mailbox: TrialMailbox): EmailApiPlugin => ({
  sendEmail: async ({ text, to }) => {
    mailbox.set(to, text);

    return Promise.resolve({});
  },
});

/**
 * Takes files without storing them, and keeps the stored ones as they are: an
 * upload of the trial passes the site's own rules, and only its row in the
 * transaction says that there was one.
 */
const forgetfulStorage = ({ getUrl }: StorageApiPlugin): StorageApiPlugin => ({
  delete: async () => Promise.resolve(),
  getUrl,
  upload: async ({ key }) => Promise.resolve({ key, url: getUrl(key) }),
});

/**
 * The app's config with everything left out that reaches beyond its database:
 * AI, payments, pushes, Redis, an external search or event bus, page cache and
 * cron. Emails land in `mailbox`. Limits, password rules, sign-in settings and
 * every permission stay the app's own; only a captcha is left out, since
 * nobody is here to solve it.
 */
export const isolatedConfig = (
  config: VitNodeApiConfig,
  {
    dbProvider,
    mailbox,
  }: { dbProvider: VitNodeApiConfig["dbProvider"]; mailbox: TrialMailbox },
): VitNodeApiConfig => {
  const { email, notifications, storage } = config;

  return {
    ...config,
    ai: undefined,
    captcha: undefined,
    content: { ...config.content, revalidateOrigins: [] },
    cron: undefined,
    dbProvider,
    ...(email
      ? {
          email: {
            ...email,
            ...(email.adapter ? { adapter: mailboxAdapter(mailbox) } : {}),
          },
        }
      : {}),
    events: undefined,
    ...(notifications
      ? { notifications: { ...notifications, push: undefined } }
      : {}),
    pageCache: undefined,
    payments: undefined,
    redis: undefined,
    search: undefined,
    ...(storage
      ? {
          storage: {
            ...storage,
            ...(storage.adapter
              ? { adapter: forgetfulStorage(storage.adapter) }
              : {}),
          },
        }
      : {}),
    updates: { enabled: false },
  };
};

export interface TrialApi {
  fetch: (request: Request, clientAddress: string) => Promise<Response>;
  /** Waits for what requests left to do after their response. */
  settle: () => Promise<void>;
}

/** The app's API with an isolated config, answering in this process only. */
export const createTrialApi = (
  vitNodeApiConfig: VitNodeApiConfig,
): TrialApi => {
  const app = new OpenAPIHono().basePath("/api");
  VitNodeAPI({ app, vitNodeApiConfig });
  const pending = new Set<Promise<unknown>>();
  const executionCtx: ExecutionContext = {
    passThroughOnException: () => undefined,
    props: {},
    waitUntil: work => {
      const task = Promise.resolve(work)
        .catch(() => undefined)
        .finally(() => pending.delete(task));
      pending.add(task);
    },
  };

  return {
    fetch: async (request, clientAddress) =>
      app.fetch(request, { clientAddress }, executionCtx),
    settle: async () => {
      while (pending.size > 0) await Promise.all(pending);
    },
  };
};

const readBody = async (response: Response): Promise<unknown> => {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

/** Somebody with a browser of their own: an address, cookies, a limit to use up. */
export class Visitor {
  constructor(
    api: Pick<TrialApi, "fetch">,
    { address, name }: { address: string; name: string },
  ) {
    this.address = address;
    this.api = api;
    this.name = name;
  }
  readonly name: string;
  /** Requests that count against the write limits so far. */
  writes = 0;
  private readonly address: string;
  private readonly api: Pick<TrialApi, "fetch">;
  private readonly cookies = new Map<string, string>();

  async send(
    method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT",
    path: string,
    body?: FormData | object,
  ): Promise<TrialAnswer> {
    if (method !== "GET") this.writes += 1;
    const isForm = body instanceof FormData;
    const response = await this.api.fetch(
      new Request(new URL(`/api/${path}`, CONFIG.web), {
        ...(body === undefined
          ? {}
          : { body: isForm ? body : JSON.stringify(body) }),
        headers: {
          // A form names its own, with the boundary between its parts.
          ...(body === undefined || isForm
            ? {}
            : { "Content-Type": "application/json" }),
          Cookie: [...this.cookies]
            .map(([name, value]) => `${name}=${value}`)
            .join("; "),
          Origin: CONFIG.web.origin,
          "X-Forwarded-For": this.address,
        },
        method,
      }),
      this.address,
    );
    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      if (value === "" || /max-age=0/i.test(header)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }

    return {
      body: await readBody(response),
      request: `${method} /api/${path}`,
      status: response.status,
    };
  }
}
