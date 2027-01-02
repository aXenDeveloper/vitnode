import type { ExecutionContext } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";

import type { VitNodeApiConfig } from "@/vitnode.config";

import { VitNodeAPI } from "@/config";
import { CONFIG } from "@/lib/config";
import { manifest } from "@/manifest";

import type { SetupClient, SetupRequest } from "./define";

export const CORE_PLUGIN = manifest.id;

/** Loopback, apart from the 127.0.0.1 a developer's own browser counts under. */
const CLIENT_ADDRESS = "127.0.0.2";

const UNLIMITED = { duration: 1, points: Number.MAX_SAFE_INTEGER };

/** An answer the API refused with. */
export class SetupRequestError extends Error {
  constructor(status: number, answer: string, request: string, what?: string) {
    super(
      `${what === undefined ? "" : `${what}: `}${answer || "refused"} (${request} answered ${String(status)})`,
    );
    this.name = "SetupRequestError";
    this.status = status;
  }
  readonly status: number;
}

/**
 * The site's own API, mounted in this process only. Requests pass the same
 * routes, validation and permission checks as a browser's. What belongs to
 * serving strangers is left out of this copy of the config: rate limits,
 * captcha, outgoing email, AI translation and the cron schedule. A site that
 * runs at the same time keeps its own.
 */
export const createSetupApi = (vitNodeApiConfig: VitNodeApiConfig) => {
  const app = new OpenAPIHono().basePath("/api");
  VitNodeAPI({
    app,
    vitNodeApiConfig: {
      ...vitNodeApiConfig,
      ai: undefined,
      captcha: undefined,
      cron: undefined,
      email: undefined,
      rateLimiter: {
        auth: UNLIMITED,
        contentWrite: UNLIMITED,
        read: UNLIMITED,
        safety: UNLIMITED,
        write: UNLIMITED,
      },
      readOnly: false,
    },
  });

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
    fetch: async (request: Request): Promise<Response> =>
      app.fetch(request, { clientAddress: CLIENT_ADDRESS }, executionCtx),
    /** Waits for the work requests left behind: notifications, search, counters. */
    settle: async (): Promise<void> => {
      while (pending.size > 0) await Promise.all(pending);
    },
  };
};

export type SetupApi = ReturnType<typeof createSetupApi>;

const readAnswer = (answer: string): string => {
  try {
    const data = JSON.parse(answer) as Record<string, unknown>;
    const issues = Array.isArray(data.issues)
      ? data.issues.map(
          ({ field, message }: { field?: string; message?: string }) =>
            [field, message].filter(Boolean).join(": "),
        )
      : [];
    const message = [data.message, data.error, data.code].find(
      value => typeof value === "string",
    );

    return [message, ...issues].filter(Boolean).join("; ") || answer;
  } catch {
    return answer;
  }
};

/** One account's cookies, sent to the API as its browser would. */
export class SetupSession implements SetupClient {
  constructor(
    api: Pick<SetupApi, "fetch">,
    plugin: string = CORE_PLUGIN,
    cookies = new Map<string, string>(),
  ) {
    this.api = api;
    this.cookies = cookies;
    this.plugin = plugin;
  }
  private readonly api: Pick<SetupApi, "fetch">;
  private readonly cookies: Map<string, string>;
  private readonly plugin: string;

  /** The same session, with paths that start at another plugin. */
  for(plugin: string): SetupSession {
    return new SetupSession(this.api, plugin, this.cookies);
  }

  async send<T = unknown>(
    path: string,
    { body, form, method, plugin = this.plugin, what }: SetupRequest = {},
  ): Promise<T> {
    const verb =
      method ?? (body === undefined && form === undefined ? "GET" : "POST");
    const response = await this.api.fetch(
      new Request(new URL(`/api/${plugin}${path}`, CONFIG.web), {
        body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
        headers: {
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          Cookie: [...this.cookies]
            .map(([name, value]) => `${name}=${value}`)
            .join("; "),
          Origin: CONFIG.web.origin,
        },
        method: verb,
      }),
    );

    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      if (value === "" || /max-age=0/i.test(header)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }

    const answer = await response.text();
    if (!response.ok) {
      throw new SetupRequestError(
        response.status,
        readAnswer(answer).slice(0, 500),
        `${verb} /api/${plugin}${path}`,
        what,
      );
    }

    return (
      response.headers.get("Content-Type")?.includes("json")
        ? JSON.parse(answer)
        : answer
    ) as T;
  }
}
