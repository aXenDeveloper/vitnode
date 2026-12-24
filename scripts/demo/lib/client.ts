/**
 * One account's HTTP session against the install: cookies in, cookies out.
 * Requests go to `api` (the site's own origin unless it uses a separate API
 * server) and always carry the site's origin, which the API trusts for CSRF.
 */
export class Client {
  readonly cookies = new Map<string, string>();

  constructor(
    readonly base: URL,
    readonly label: string,
    readonly api: URL = base,
  ) {}

  async request<T = unknown>(
    path: string,
    options: { body?: unknown; form?: FormData; method?: string } = {},
  ): Promise<{ data: T; ok: boolean; status: number }> {
    // The API rate-limits sign-ins and writes; wait as long as it asks, a few
    // times, instead of failing the run.
    for (let attempt = 1; ; attempt++) {
      const result = await this.attempt<T>(path, options);
      const wait = Number(result.retryAfter);
      if (result.status !== 429 || attempt === 5 || !(wait > 0)) return result;
      console.log(
        `  rate limited on ${path}, waiting ${String(wait)} s (${this.label})`,
      );
      await new Promise(resolve =>
        setTimeout(resolve, Math.min(wait, 120) * 1000),
      );
    }
  }

  private async attempt<T>(
    path: string,
    {
      body,
      form,
      method = "GET",
    }: { body?: unknown; form?: FormData; method?: string },
  ): Promise<{
    data: T;
    ok: boolean;
    retryAfter: null | string;
    status: number;
  }> {
    let response: Response;
    // A dev server that restarts (its watcher reloads on file changes) refuses
    // connections for a few seconds, or drops the ones in flight. A refused
    // request never arrived, so it is always sent again; a dropped one only
    // when sending it twice changes nothing (GET, PUT, DELETE), never a POST.
    for (let refused = 0; ; refused++) {
      try {
        response = await this.fetchOnce(path, { body, form, method });
        break;
      } catch (error) {
        const code = (error as { cause?: { code?: string } }).cause?.code;
        const retry =
          code === "ECONNREFUSED" || (method !== "POST" && code !== undefined);
        if (retry && refused < 30) {
          if (refused === 0) {
            console.log(`  ${this.api.origin} is restarting, waiting for it`);
          }
          await new Promise(resolve => setTimeout(resolve, 2000));
          continue;
        }
        throw new Error(
          `${method} ${path} as ${this.label}: ${error instanceof Error ? error.message : String(error)}${code ? ` (${code})` : ""}. Is the API running at ${this.api.origin}?`,
        );
      }
    }

    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      if (value === "" || /max-age=0/i.test(header)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }

    const text = await response.text();
    let data: unknown = text;
    if (response.headers.get("content-type")?.includes("json")) {
      try {
        data = JSON.parse(text);
      } catch {
        // keep the raw text
      }
    }

    return {
      data: data as T,
      ok: response.status >= 200 && response.status < 400,
      retryAfter: response.headers.get("retry-after"),
      status: response.status,
    };
  }

  private async fetchOnce(
    path: string,
    { body, form, method }: { body?: unknown; form?: FormData; method: string },
  ): Promise<Response> {
    return await fetch(new URL(path, this.api), {
      // fetch sets the multipart boundary itself for a FormData body.
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
      headers: {
        ...(body === undefined || form
          ? {}
          : { "content-type": "application/json" }),
        cookie: [...this.cookies]
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
        origin: this.base.origin,
      },
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
  }

  /** Like `request`, but a refusal throws with the server's answer. */
  async send<T = unknown>(
    path: string,
    options: { body?: unknown; form?: FormData; method?: string } = {},
  ): Promise<T> {
    const result = await this.request<T>(path, options);
    if (!result.ok) {
      throw new Error(
        `${options.method ?? "GET"} ${path} as ${this.label} -> ${answerOf(result)}`,
      );
    }

    return result.data;
  }
}

export const api = (plugin: string, path: string): string =>
  `/api/${plugin}${path}`;

export const CORE_PLUGIN = "@vitnode/core";

/** What the server answered, for a log line or an error. */
export const answerOf = (result: { data: unknown; status: number }): string =>
  `${String(result.status)} ${JSON.stringify(result.data).slice(0, 300)}`;
