/** A route in the old application, before locale prefixes. */
export interface RedirectSource {
  /** Required query keys. Values are literals or captures such as ":id". */
  query?: Readonly<Record<string, string>>;
  /** Internal path with optional :name, :id-:slug or final :rest* segments. */
  source: string;
}

/** One public Content Engine item, resolved as a guest on every match. */
export interface RedirectContent {
  /** The content type's publicApi.path, e.g. "topics". */
  content: string;
  /** A literal ID or a captured parameter, e.g. ":id". */
  id: number | string;
  /** Optional old-to-new IDs. Missing keys skip the redirect. */
  ids?: Readonly<Record<string, number | string>>;
  /** Registered plugin ID, e.g. "@vitnode/forum". */
  plugin: string;
}

/** Inputs available to a server-side destination callback. */
export interface RedirectContext {
  /** Language of the incoming URL. */
  locale: string;
  /** Decoded path and query captures. A wildcard joins segments with "/". */
  params: Readonly<Record<string, string>>;
  /** Aborted when the request is cancelled. */
  signal: AbortSignal;
}

type Target = null | RedirectContent | string;

/** A single server-only redirect, declared in vitnode.server.config.ts. */
export interface RedirectRule extends RedirectSource {
  /** Internal path, content reference or resolver. Return null to resume routing. */
  destination:
    | RedirectContent
    | string
    | ((context: RedirectContext) => Promise<Target> | Target);
  /** Use 308 instead of 307. Defaults to false. */
  permanent?: boolean;
  /** Explicit HTTP status. Omit permanent when setting this. */
  status?: 301 | 302 | 307 | 308;
}
