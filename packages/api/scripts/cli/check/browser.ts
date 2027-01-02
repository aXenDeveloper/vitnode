import type { ChildProcess } from "node:child_process";
import type { Readable, Writable } from "node:stream";

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Env } from "../context";

import { errorMessage } from "../errors";
import { freshShellEnv } from "./environment";

const START_TIMEOUT_MS = 20_000;
const CALL_TIMEOUT_MS = 30_000;

type Params = Record<string, unknown>;

interface Message {
  error?: { message: string };
  id?: number;
  method?: string;
  params?: Params;
  result?: Params;
  sessionId?: string;
}

interface Call {
  reject: (error: Error) => void;
  resolve: (result: Params) => void;
  timer: ReturnType<typeof setTimeout>;
}

export type BrowserEvent = (method: string, params: Params) => void;

const launchArguments = (profile: string): string[] => [
  "--headless",
  // The commands travel over two pipes, so no port is opened.
  "--remote-debugging-pipe",
  `--user-data-dir=${profile}`,
  "--disable-background-networking",
  "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows",
  "--disable-component-update",
  "--disable-default-apps",
  "--disable-dev-shm-usage",
  "--disable-extensions",
  "--disable-renderer-backgrounding",
  "--disable-sync",
  "--hide-scrollbars",
  "--metrics-recording-only",
  "--mute-audio",
  "--no-default-browser-check",
  "--no-first-run",
  "--no-startup-window",
  "--password-store=basic",
  "--use-mock-keychain",
  // Chromium refuses its sandbox to root, as in most containers.
  ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
];

/** A headless browser of this command's own, driven over the DevTools protocol. */
export class Browser {
  private constructor(child: ChildProcess, profile: string) {
    this.child = child;
    this.profile = profile;
    this.input = child.stdio[3] as Writable;
    const output = child.stdio[4] as Readable;
    const chunks: Buffer[] = [];
    output.on("data", (chunk: Buffer) => {
      let rest = chunk;
      for (;;) {
        const end = rest.indexOf(0);
        if (end === -1) break;
        chunks.push(rest.subarray(0, end));
        this.receive(Buffer.concat(chunks.splice(0)).toString("utf8"));
        rest = rest.subarray(end + 1);
      }
      if (rest.length > 0) chunks.push(rest);
    });
    this.input.on("error", () => undefined);
    output.on("error", () => undefined);
    child.stderr?.on("data", (chunk: Buffer) => {
      this.log = `${this.log}${chunk.toString("utf8")}`.slice(-2000);
    });
    child.once("error", error => {
      this.end(errorMessage(error));
    });
    child.once("exit", () => {
      this.end("the browser closed");
    });
  }

  private readonly calls = new Map<number, Call>();
  private readonly child: ChildProcess;
  private ended: null | string = null;
  private readonly input: Writable;
  private lastId = 0;
  private readonly listeners = new Map<string, BrowserEvent>();
  private log = "";
  private readonly profile: string;

  /** @throws When the browser does not start. */
  static async launch(executable: string, env: Env): Promise<Browser> {
    const profile = mkdtempSync(join(tmpdir(), "vitnode-check-"));
    const browser = new Browser(
      spawn(executable, launchArguments(profile), {
        env: freshShellEnv(env),
        stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"],
        windowsHide: true,
      }),
      profile,
    );
    try {
      await browser.send("Browser.getVersion", {}, undefined, START_TIMEOUT_MS);
    } catch (error) {
      const reason =
        browser.log
          .split("\n")
          .find(line => /sandbox|error while loading/i.test(line)) ??
        errorMessage(error);
      await browser.close();
      throw new Error(reason.trim().slice(0, 300), { cause: error });
    }

    return browser;
  }

  private end(reason: string): void {
    this.ended ??= reason;
    for (const { reject, timer } of this.calls.values()) {
      clearTimeout(timer);
      reject(new Error(this.ended));
    }
    this.calls.clear();
  }

  private receive(text: string): void {
    const message = JSON.parse(text) as Message;
    if (message.id === undefined) {
      if (message.method === undefined) return;
      this.listeners.get(message.sessionId ?? "")?.(
        message.method,
        message.params ?? {},
      );

      return;
    }
    const call = this.calls.get(message.id);
    if (!call) return;
    this.calls.delete(message.id);
    clearTimeout(call.timer);
    if (message.error) call.reject(new Error(message.error.message));
    else call.resolve(message.result ?? {});
  }

  async close(): Promise<void> {
    const exited = new Promise<void>(resolve => {
      if (this.child.exitCode !== null || this.child.pid === undefined) {
        resolve();
      } else {
        this.child.once("exit", () => {
          resolve();
        });
      }
    });
    void this.send("Browser.close").catch(() => undefined);
    const timer = setTimeout(() => this.child.kill("SIGKILL"), 3000);
    await exited;
    clearTimeout(timer);
    rmSync(this.profile, {
      force: true,
      maxRetries: 5,
      recursive: true,
      retryDelay: 100,
    });
  }

  /** A window of its own, like a private one: it shares no cookies or storage. */
  async openContext(): Promise<string> {
    const { browserContextId } = await this.send("Target.createBrowserContext");

    return browserContextId as string;
  }

  /** Opens an empty page and resolves with a handle for it. */
  async openPage(
    onEvent: BrowserEvent,
    browserContextId?: string,
  ): Promise<BrowserPage> {
    const { targetId } = (await this.send("Target.createTarget", {
      ...(browserContextId === undefined ? {} : { browserContextId }),
      newWindow: true,
      url: "about:blank",
    })) as { targetId: string };
    const { sessionId } = (await this.send("Target.attachToTarget", {
      flatten: true,
      targetId,
    })) as { sessionId: string };
    this.listeners.set(sessionId, onEvent);

    return {
      close: async () => {
        this.listeners.delete(sessionId);
        await this.send("Target.closeTarget", { targetId });
      },
      send: async <T = Params>(method: string, params?: Params) =>
        (await this.send(method, params, sessionId)) as T,
    };
  }

  async send(
    method: string,
    params: Params = {},
    sessionId?: string,
    timeoutMs = CALL_TIMEOUT_MS,
  ): Promise<Params> {
    if (this.ended !== null) throw new Error(this.ended);
    this.lastId += 1;
    const id = this.lastId;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.calls.delete(id);
        reject(new Error(`The browser did not answer ${method} in time.`));
      }, timeoutMs);
      this.calls.set(id, { reject, resolve, timer });
      this.input.write(
        `${JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) })}\0`,
      );
    });
  }
}

export interface BrowserPage {
  close: () => Promise<void>;
  send: <T = Params>(method: string, params?: Params) => Promise<T>;
}
