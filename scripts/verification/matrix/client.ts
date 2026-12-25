import { setTimeout as sleep } from "node:timers/promises";

import { VerificationError } from "../errors.ts";

export const CORE = "/api/@vitnode/core";
export const BLOG = "/api/@vitnode/blog";
export const FORUM = "/api/@vitnode/forum";

/** Where a running installation answers. The same for a Single App. */
export interface Address {
  api: string;
  web: string;
}

type Method = "DELETE" | "GET" | "PATCH" | "POST" | "PUT";

export interface Answer {
  headers: Headers;
  status: number;
  text: string;
}

/** The global WebSocket, which takes headers in Node.js only. */
type SocketConstructor = new (
  url: string,
  options: { headers: Record<string, string> },
) => WebSocket;

/** Asks until `accept` agrees with an answer or `signal` ends the wait. */
export const poll = async <T>(
  {
    signal,
    timeoutMs = 20_000,
    what,
  }: { signal: AbortSignal; timeoutMs?: number; what: string },
  ask: () => Promise<T>,
  accept: (answer: T) => boolean,
): Promise<T> => {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const answer = await ask();
    if (accept(answer)) return answer;
    if (signal.aborted) throw signal.reason;
    if (Date.now() > end) {
      throw new VerificationError(
        "unexpected",
        `${what} did not happen within ${String(timeoutMs / 1000)} seconds.`,
        [JSON.stringify(answer)?.slice(0, 600) ?? "no answer"],
      );
    }
    await sleep(250, undefined, { signal }).catch(() => undefined);
  }
};

/**
 * One person's HTTP session: cookies in, cookies out, and the site's origin on
 * every request, as a browser sends it. No browser is involved.
 */
export class Visitor {
  readonly address: Address;
  readonly name: string;
  readonly #cookies = new Map<string, string>();
  readonly #signal: AbortSignal;

  constructor(name: string, address: Address, signal: AbortSignal) {
    this.name = name;
    this.address = address;
    this.#signal = signal;
  }

  async request(
    method: Method,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<Answer> {
    const base = path.startsWith("/api/") ? this.address.api : this.address.web;
    const response = await fetch(new URL(path, base), {
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      headers: {
        accept: path.startsWith("/api/") ? "application/json" : "text/html",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        cookie: this.#cookieHeader(),
        origin: this.address.web,
        ...headers,
      },
      method,
      redirect: "manual",
      signal: AbortSignal.any([this.#signal, AbortSignal.timeout(60_000)]),
    });
    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      if (value === "" || /max-age=0/i.test(header)) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }

    return {
      headers: response.headers,
      status: response.status,
      text: await response.text(),
    };
  }

  /** Sends JSON and returns the JSON answer. A refusal fails the run. */
  async send<T = unknown>(
    method: Method,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const { status, text } = await this.request(method, path, body);
    if (status < 200 || status >= 300) {
      throw new VerificationError(
        "unexpected",
        `${method} ${path} answered ${String(status)} to ${this.name}.`,
        [text.slice(0, 600)],
      );
    }

    return (/^[[{]/.test(text) ? JSON.parse(text) : text) as T;
  }

  /** The server-rendered page, as somebody without JavaScript gets it. */
  async page(path: string): Promise<string> {
    const { status, text } = await this.request("GET", path);
    if (status !== 200) {
      throw new VerificationError(
        "unexpected",
        `${path} answered ${String(status)} to ${this.name}.`,
        [text.slice(0, 600)],
      );
    }

    return text;
  }

  /**
   * Polls a page until it holds `text`: public pages are cached, and the first
   * view after a change may still be the copy from before it.
   */
  async pageWith(path: string, text: string): Promise<string> {
    return poll(
      { signal: this.#signal, what: `${path} with “${text}”` },
      async () => this.page(path),
      html => html.includes(text),
    );
  }

  /** The same person on another server of the same site. */
  at(address: Address): Visitor {
    const other = new Visitor(this.name, address, this.#signal);
    this.#cookies.forEach((value, name) => other.#cookies.set(name, value));

    return other;
  }

  /** Opens VitNode's WebSocket with this person's session. */
  async socket(): Promise<{ close: () => void; frames: string[] }> {
    const socket = new (WebSocket as unknown as SocketConstructor)(
      `${this.address.api.replace(/^http/, "ws")}/api/ws`,
      { headers: { cookie: this.#cookieHeader(), origin: this.address.web } },
    );
    const frames: string[] = [];
    socket.addEventListener("message", ({ data }) => {
      frames.push(String(data));
    });
    await new Promise<void>((resolve, reject) => {
      const refuse = () => {
        reject(
          new VerificationError(
            "unexpected",
            `The WebSocket at ${this.address.api}/api/ws refused ${this.name}.`,
          ),
        );
      };
      socket.addEventListener("open", () => {
        resolve();
      });
      socket.addEventListener("error", refuse);
      socket.addEventListener("close", refuse);
      AbortSignal.any([
        this.#signal,
        AbortSignal.timeout(15_000),
      ]).addEventListener("abort", refuse);
    });

    return {
      close: () => {
        socket.close();
      },
      frames,
    };
  }

  #cookieHeader(): string {
    return [...this.#cookies]
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }
}
