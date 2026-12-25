import { createHash } from "node:crypto";

import { VerificationError } from "../errors.ts";

export const CORE = "/api/@vitnode/core";
export const BLOG = "/api/@vitnode/blog";
export const FORUM = "/api/@vitnode/forum";

export interface Answer {
  body: Buffer;
  json: unknown;
  status: number;
  type: string;
}

interface Request {
  body?: unknown;
  form?: FormData;
  method?: string;
}

/**
 * One visitor: cookies and an address of its own, passed on the way a reverse
 * proxy does, so visitors do not share a rate limit.
 */
export class Visitor {
  readonly #address: string;
  readonly #cookies = new Map<string, string>();
  #origin: string;
  readonly label: string;

  constructor(origin: string, label: string) {
    // The same person comes back from the same address.
    const [byte] = createHash("sha256").update(label).digest();
    this.#address = `198.51.100.${String((byte % 250) + 1)}`;
    this.#origin = origin;
    this.label = label;
  }

  /** The same browser, cookies included, at another copy of the site. */
  at(origin: string): Visitor {
    const copy = new Visitor(origin, this.label);
    this.#cookies.forEach((value, name) => copy.#cookies.set(name, value));

    return copy;
  }

  async request(path: string, options: Request = {}): Promise<Answer> {
    const { body, form, method = "GET" } = options;
    const response = await fetch(new URL(path, this.#origin), {
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        cookie: [...this.#cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
        origin: this.#origin,
        "x-forwarded-for": this.#address,
      },
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(";");
      const at = pair.indexOf("=");
      const value = pair.slice(at + 1).trim();
      if (value === "" || /max-age=0\b/i.test(header)) {
        this.#cookies.delete(pair.slice(0, at).trim());
      } else this.#cookies.set(pair.slice(0, at).trim(), value);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    const type = response.headers.get("content-type") ?? "";

    return {
      body: bytes,
      json: type.includes("json") ? JSON.parse(bytes.toString("utf8")) : null,
      status: response.status,
      type,
    };
  }

  /** Like `request`, but a refusal ends the run with the server's answer. */
  async send<T = unknown>(path: string, options: Request = {}): Promise<T> {
    const { body, json, status } = await this.request(path, options);
    if (status < 200 || status >= 300) {
      throw new VerificationError(
        "command-failed",
        `${options.method ?? "GET"} ${path} as ${this.label} answered ${String(status)}.`,
        [body.toString("utf8").slice(0, 400)],
      );
    }

    return json as T;
  }

  async post<T = unknown>(path: string, body: unknown = {}): Promise<T> {
    return this.send<T>(path, { body, method: "POST" });
  }

  async put<T = unknown>(path: string, body: unknown = {}): Promise<T> {
    return this.send<T>(path, { body, method: "PUT" });
  }
}
