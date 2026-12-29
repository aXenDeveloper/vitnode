import type { RedirectContent, RedirectRule } from "./types";

const PARAM = /^:([a-zA-Z_]\w*)(\*)?$/;
const PAIR = /^:([a-zA-Z_]\w*)-:([a-zA-Z_]\w*)$/;
const TOKEN = /:([a-zA-Z_]\w*)(\*)?/g;
const UNSAFE = /[\\/?#]|\p{Cc}/u;

export const trimSlash = (path: string) =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

const safePart = (value: string) =>
  value !== "" && value !== "." && value !== ".." && !UNSAFE.test(value);

function decode(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return "";
  }
}

// Most imported aliases are already normalized ASCII paths. Avoid splitting
// them and constructing URL objects for every record at Worker startup.
const plainPath = (path: string) =>
  /^\/[a-zA-Z0-9_~./-]*$/.test(path) &&
  !path.includes("//") &&
  !path.includes("/.");

/** Check segments before URL normalization can turn a local path into //host. */
export const validPath = (path: string) =>
  plainPath(path) ||
  (path.startsWith("/") &&
    trimSlash(path)
      .slice(1)
      .split("/")
      .every(part => safePart(decode(part))));

export const validContent = ({ plugin, content }: RedirectContent) =>
  /^(@[\w.-]+\/)?[\w-][\w.-]*$/.test(plugin) && /^[\w-]+$/.test(content);

export const encodePath = (path: string) =>
  plainPath(path) ? path : new URL(path, "https://internal.invalid").pathname;

type Params = Record<string, string>;
type Capture = (part: string, params: Params) => boolean;
interface Compiled {
  match: (path: string, url?: URL) => null | Params;
  rule: RedirectRule;
  specific: boolean;
}

function fail(source: string, message: string): never {
  throw new Error(`[VitNode redirects] ${source}: ${message}`);
}

function compile(rule: RedirectRule) {
  const { destination, source } = rule;
  if (!validPath(source)) fail(source, "expected an internal path");
  if (
    rule.status !== undefined &&
    (rule.permanent !== undefined ||
      ![301, 302, 307, 308].includes(rule.status))
  )
    fail(source, "choose a status or permanent");
  const path = trimSlash(encodePath(source));
  if (
    !Object.keys(rule.query ?? {}).length &&
    !/[:*]/.test(path) &&
    typeof destination === "string" &&
    !destination.includes(":")
  ) {
    if (!validPath(destination))
      fail(source, "expected an internal destination");
    return { path, rule, fixed: true as const };
  }
  const names = new Set<string>();
  const bind = (key: string) => {
    if (names.has(key)) fail(source, `duplicate capture ${key}`);
    names.add(key);
  };

  const parts = path.slice(1).split("/");
  let wildcard = false;
  const segments: Capture[] = parts.map((part, index) => {
    const pair = PAIR.exec(part);
    if (pair) {
      const [, id, slug] = pair;
      bind(id);
      bind(slug);
      return (value, params) => {
        const split = value.indexOf("-");
        if (split < 1 || split === value.length - 1) return false;
        params[id] = value.slice(0, split);
        params[slug] = value.slice(split + 1);
        return true;
      };
    }
    const param = PARAM.exec(part);
    if (!param) {
      if (/[:*]/.test(part)) fail(source, "invalid parameter");
      const literal = decode(part);
      return value => value === literal;
    }
    bind(param[1]);
    wildcard = Boolean(param[2]);
    if (wildcard && index !== parts.length - 1)
      fail(source, "wildcard must be last");
    return (value, params) => {
      params[param[1]] = value;
      return true;
    };
  });

  const dynamic = names.size > 0;
  const query = Object.entries(rule.query ?? {}).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  for (const [key, value] of query) {
    if (
      !key ||
      (value.startsWith(":") && (!PARAM.test(value) || value.endsWith("*")))
    )
      fail(source, "invalid query parameter");
    if (value.startsWith(":")) bind(value.slice(1));
  }
  if (typeof destination !== "function") {
    const template =
      typeof destination === "string" ? destination : String(destination.id);
    if (typeof destination === "string" && !validPath(template))
      fail(source, "expected an internal destination");
    if (
      typeof destination === "object" &&
      (!validContent(destination) ||
        !template ||
        (template.includes(":") &&
          (!PARAM.test(template) || template.endsWith("*"))))
    )
      fail(source, "invalid content reference");
    for (const [, name] of template.matchAll(TOKEN)) {
      if (!names.has(name)) fail(source, `unknown parameter ${name}`);
    }
  }

  const match: Compiled["match"] = (pathname, search) => {
    const params: Params = Object.create(null);
    if (dynamic) {
      const values = pathname.slice(1).split("/").map(decode);
      if (
        values.length < segments.length ||
        (!wildcard && values.length !== segments.length) ||
        !values.every(safePart)
      )
        return null;
      for (const [i, test] of segments.entries()) {
        const value =
          wildcard && i === segments.length - 1
            ? values.slice(i).join("/")
            : values[i];
        if (!test(value, params)) return null;
      }
    }
    for (const [key, expected] of query) {
      if (!search) return null;
      const values = search.searchParams.getAll(key);
      if (values.length !== 1) return null;
      if (expected.startsWith(":")) {
        if (!safePart(values[0])) return null;
        params[expected.slice(1)] = values[0];
      } else if (values[0] !== expected) return null;
    }
    return params;
  };

  const signature = JSON.stringify([
    path.replaceAll(TOKEN, (_, _name: string, star: string) =>
      star ? ":_*" : ":_",
    ),
    query.map(([key, v]) => [key, v.startsWith(":") ? ":_" : v]),
  ]);
  return {
    fixed: false as const,
    dynamic,
    match,
    path,
    rule,
    signature,
    specific: query.length > 0,
  };
}

export const interpolate = (template: string, params: Params) =>
  template.replaceAll(TOKEN, (_, name: string, star: string) =>
    star
      ? params[name].split("/").map(encodeURIComponent).join("/")
      : encodeURIComponent(params[name]),
  );

function find(bucket: Compiled[] | undefined, path: string, url?: URL) {
  if (bucket) {
    for (const { match, rule } of bucket) {
      const params = match(path, url);
      if (params) return { params, rule };
    }
  }
  return null;
}

const prefix = (path: string) => path.split("/", 2)[1];

/** Build once per server entry. Only the matching prefix needs pattern checks. */
export function compileRedirects(rules: readonly RedirectRule[]) {
  const fixed = new Map<string, RedirectRule>();
  const exact = new Map<string, Compiled[]>();
  const patterns = new Map<string, Compiled[]>();
  const signatures = new Set<string>();

  for (const rule of rules) {
    const item = compile(rule);
    const signature =
      item.fixed || (!item.dynamic && !item.specific)
        ? item.path
        : item.signature;
    if (signatures.has(signature)) fail(item.path, "duplicate rule");
    signatures.add(signature);
    if (item.fixed) {
      fixed.set(item.path, rule);
      continue;
    }
    const table = item.dynamic ? patterns : exact;
    const first = prefix(item.path);
    const key = item.dynamic ? (first.startsWith(":") ? "" : first) : item.path;
    const bucket = table.get(key) ?? [];
    bucket.push(item);
    table.set(key, bucket);
  }
  for (const table of [exact, patterns]) {
    for (const bucket of table.values()) {
      bucket.sort((a, b) => Number(b.specific) - Number(a.specific));
    }
  }
  for (const [source, rule] of fixed) {
    // All rules must point directly to the final page. This also catches
    // fixed cycles in a single pass, regardless of chain length.
    if (
      typeof rule.destination === "string" &&
      fixed.has(trimSlash(encodePath(rule.destination)))
    ) {
      fail(source, "redirect chain or cycle");
    }
  }

  return (pathname: string, url?: URL) => {
    const path = trimSlash(pathname);
    const specific = find(exact.get(path), path, url);
    if (specific) return specific;
    const rule = fixed.get(path);
    if (rule) return { params: Object.create(null) as Params, rule };
    if (!patterns.size) return null;
    return (
      find(patterns.get(prefix(path)), path, url) ??
      find(patterns.get(""), path, url)
    );
  };
}
