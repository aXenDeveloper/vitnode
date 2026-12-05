/** One account's HTTP session against the install: cookies in, cookies out. */
export class Client {
  readonly cookies = new Map<string, string>();

  constructor(
    readonly base: URL,
    readonly label: string,
  ) {}

  async request<T = unknown>(
    path: string,
    {
      body,
      form,
      method = "GET",
    }: { body?: unknown; form?: FormData; method?: string } = {},
  ): Promise<{ data: T; ok: boolean; status: number }> {
    let response: Response;
    try {
      response = await fetch(new URL(path, this.base), {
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
    } catch (error) {
      throw new Error(
        `${method} ${path} as ${this.label}: ${error instanceof Error ? error.message : String(error)}. Is the app running at ${this.base.origin}?`,
      );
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
      status: response.status,
    };
  }

  /** Like `request`, but a refusal throws with the server's answer. */
  async send<T = unknown>(
    path: string,
    options: { body?: unknown; form?: FormData; method?: string } = {},
  ): Promise<T> {
    const result = await this.request<T>(path, options);
    if (!result.ok) {
      throw new Error(
        `${options.method ?? "GET"} ${path} as ${this.label} -> ${String(result.status)} ${JSON.stringify(result.data).slice(0, 400)}`,
      );
    }

    return result.data;
  }
}

export const api = (plugin: string, path: string): string =>
  `/api/${plugin}${path}`;

export const CORE_PLUGIN = "@vitnode/core";
