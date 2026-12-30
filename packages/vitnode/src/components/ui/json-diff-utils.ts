/** A parsed JSON value. Use plain objects, finite numbers and dense arrays. */
export type JsonDiffValue =
  | boolean
  | null
  | number
  | string
  | readonly JsonDiffValue[]
  | { readonly [key: string]: JsonDiffValue | undefined };

/** The JSON type of a value. */
export type JsonDiffType =
  | "array"
  | "boolean"
  | "null"
  | "number"
  | "object"
  | "string";

/** Where a value sits, from the root down. */
type Keys = readonly string[];

/** One difference between two snapshots. */
export interface JsonChange {
  after: JsonDiffValue | undefined;
  /** True when a reader of the old value may trip over it. */
  breaks: boolean;
  before: JsonDiffValue | undefined;
  keys: Keys;
  kind: "added" | "changed" | "emptied" | "removed" | "renamed" | "retyped";
  path: string;
  /** Where the old value is now. */
  to?: { keys: Keys; path: string };
}

const typeOf = (value: JsonDiffValue): JsonDiffType =>
  value === null
    ? "null"
    : Array.isArray(value)
      ? "array"
      : (typeof value as "boolean" | "number" | "object" | "string");

export const jsonTypes = ({ after, before }: JsonChange) => ({
  after: typeOf(after ?? null),
  before: typeOf(before ?? null),
});

const isContainer = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

const child = (value: unknown, key: string): JsonDiffValue | undefined =>
  isContainer(value) && Object.hasOwn(value, key)
    ? (value as Record<string, JsonDiffValue>)[key]
    : undefined;

const definedKeys = (value: object) =>
  Object.keys(value).filter(key => child(value, key) !== undefined);

const isEmpty = (value: JsonDiffValue) =>
  value === null ||
  value === "" ||
  (isContainer(value) && definedKeys(value).length === 0);

const segment = (parent: unknown, key: string, isFirst: boolean) =>
  Array.isArray(parent)
    ? `[${key}]`
    : /^[a-zA-Z_$][\w$]*$/.test(key)
      ? `${isFirst ? "" : "."}${key}`
      : `[${JSON.stringify(key)}]`;

/**
 * Text, numbers and nothing else: the values worth recognizing elsewhere.
 * `true` or `""` turning up twice says nothing.
 */
const isTelling = (value: JsonDiffValue | undefined) =>
  typeof value === "number" || (typeof value === "string" && value !== "");

/** Finds where the values that went missing turn up in the new parts. */
const followValues = (changes: JsonChange[]) => {
  const lost = changes.filter(
    ({ before, kind }) =>
      (kind === "removed" || kind === "retyped") && isTelling(before),
  );
  if (!lost.length) return changes;

  const places = new Map<
    unknown,
    { change: JsonChange; keys: Keys; path: string }[]
  >();
  const visit = (
    change: JsonChange,
    value: JsonDiffValue | undefined,
    keys: Keys,
    path: string,
  ) => {
    if (isContainer(value)) {
      for (const key of Object.keys(value)) {
        visit(
          change,
          child(value, key),
          [...keys, key],
          path + segment(value, key, !keys.length),
        );
      }
    } else if (isTelling(value)) {
      const found = places.get(value) ?? [];
      found.push({ change, keys, path });
      places.set(value, found);
    }
  };
  for (const change of changes) {
    if (change.kind === "added" || change.kind === "retyped") {
      visit(change, change.after, change.keys, change.path);
    }
  }

  const renamed = new Set<JsonChange>();
  for (const change of lost) {
    const found = places.get(change.before);
    const [place] = found ?? [];
    // Two candidates: a guess would mislead.
    if (!place || found?.length !== 1) continue;
    change.to = { keys: place.keys, path: place.path };
    if (
      change.kind === "removed" &&
      place.change.kind === "added" &&
      place.keys === place.change.keys &&
      place.keys.length === change.keys.length &&
      place.keys.slice(0, -1).every((key, index) => key === change.keys[index])
    ) {
      change.kind = "renamed";
      renamed.add(place.change);
    }
  }

  return changes.filter(change => !renamed.has(change));
};

/**
 * Lists the paths that differ. Object keys compare independently of order and
 * arrays by index. With `breaking`, a container that lost everything counts as
 * one change, and removed values are looked up in the new parts.
 */
export const diffJson = (
  original: JsonDiffValue,
  updated: JsonDiffValue,
  breaking = false,
): JsonChange[] => {
  const changes: JsonChange[] = [];

  const visit = (
    before: JsonDiffValue | undefined,
    after: JsonDiffValue | undefined,
    keys: Keys,
    path: string,
  ) => {
    if (before === after) return;

    const emptied =
      breaking &&
      before !== undefined &&
      after !== undefined &&
      isEmpty(after) &&
      !isEmpty(before);

    if (
      !emptied &&
      isContainer(before) &&
      isContainer(after) &&
      Array.isArray(before) === Array.isArray(after)
    ) {
      for (const key of new Set([
        ...Object.keys(before),
        ...Object.keys(after),
      ])) {
        visit(
          child(before, key),
          child(after, key),
          [...keys, key],
          path + segment(before, key, !keys.length),
        );
      }

      return;
    }

    const kind =
      before === undefined
        ? "added"
        : after === undefined
          ? "removed"
          : emptied
            ? "emptied"
            : before !== null &&
                after !== null &&
                typeOf(before) !== typeOf(after)
              ? "retyped"
              : "changed";
    changes.push({
      after,
      before,
      breaks: breaking && kind !== "added" && kind !== "changed",
      keys,
      kind,
      path: path || "$",
    });
  };

  visit(original, updated, [], "");

  return breaking ? followValues(changes) : changes;
};

/** One line of an excerpt. `more` lines stand for hidden neighbours. */
export interface JsonLine {
  /** Indentation steps. */
  depth: number;
  hidden?: number;
  id: string;
  text: string;
  tone: "context" | "missing" | "more" | "target";
}

const NEIGHBOURS = 2;
const MAX_ENTRIES = 9;
const MAX_LINES = 60;

const preview = (value: JsonDiffValue) => {
  if (isContainer(value)) {
    const inside = isEmpty(value) ? "" : "…";

    return Array.isArray(value) ? `[${inside}]` : `{${inside}}`;
  }
  // Neighbours only give context. Their full text is noise.
  const text = JSON.stringify(
    typeof value === "string" ? value.slice(0, 81) : value,
  );

  return text.length > 80 ? `${text.slice(0, 79)}…"` : text;
};

/**
 * The object or list around `keys` in one snapshot: the value itself in full,
 * a few neighbours folded to one line each. When the key isn't in this
 * snapshot, a `missing` line stands where it is in `other`.
 */
export const jsonExcerpt = (
  root: JsonDiffValue,
  keys: Keys,
  other: { keys: Keys; root: JsonDiffValue },
): JsonLine[] => {
  const target = keys.at(-1);
  const lines: JsonLine[] = [];

  const pushTarget = (
    value: JsonDiffValue,
    depth: number,
    label: string,
    comma: string,
  ) => {
    const text = (JSON.stringify(value, null, 2) ?? "").split("\n");
    for (const [index, line] of text.slice(0, MAX_LINES).entries()) {
      const content = line.trimStart();
      const isLast = index === text.length - 1;
      lines.push({
        depth: depth + (line.length - content.length) / 2,
        id: `target-${index}`,
        text: `${index ? "" : label}${content}${isLast ? comma : ""}`,
        tone: "target",
      });
    }
    if (text.length > MAX_LINES) {
      lines.push({
        depth,
        hidden: text.length - MAX_LINES,
        id: "target-more",
        text: "",
        tone: "more",
      });
    }
  };

  if (target === undefined) {
    pushTarget(root, 0, "", "");

    return lines;
  }

  const parentOf = (value: JsonDiffValue, path: Keys) =>
    path
      .slice(0, -1)
      .reduce<JsonDiffValue | undefined>(
        (node, key) => child(node, key),
        value,
      );
  const parent = parentOf(root, keys);
  if (!isContainer(parent)) return lines;

  const isList = Array.isArray(parent);
  const entries = definedKeys(parent);
  let at = entries.indexOf(target);
  const isMissing = at === -1;
  if (isMissing) {
    // Stand after the nearest neighbour that comes first on the other side.
    const otherParent = parentOf(other.root, other.keys);
    const otherKeys = isContainer(otherParent) ? definedKeys(otherParent) : [];
    const known = new Set(entries);
    const previous = otherKeys
      .slice(0, Math.max(otherKeys.indexOf(other.keys.at(-1) ?? ""), 0))
      .findLast(key => known.has(key));
    at = previous === undefined ? 0 : entries.indexOf(previous) + 1;
  }

  const parentKey = keys.at(-2);
  const isInList = Array.isArray(parentOf(root, keys.slice(0, -1)));
  const label =
    parentKey === undefined || isInList ? "" : `${JSON.stringify(parentKey)}: `;
  const isWhole = entries.length <= MAX_ENTRIES;
  const from = isWhole ? 0 : Math.max(at - NEIGHBOURS, 0);
  const to = isWhole
    ? entries.length
    : Math.min(at + NEIGHBOURS + (isMissing ? 0 : 1), entries.length);
  const missing: JsonLine = {
    depth: 1,
    id: "missing",
    text: "",
    tone: "missing",
  };

  lines.push({
    depth: 0,
    id: "open",
    text: `${label}${isList ? "[" : "{"}`,
    tone: "context",
  });
  if (from > 0) {
    lines.push({ depth: 1, hidden: from, id: "above", text: "", tone: "more" });
  }
  for (let index = from; index < to; index++) {
    const key = entries[index] ?? "";
    const value = child(parent, key);
    if (value === undefined) continue;
    const name = isList ? "" : `${JSON.stringify(key)}: `;
    const comma = index < entries.length - 1 ? "," : "";
    if (index === at && isMissing) lines.push(missing);
    if (index === at && !isMissing) pushTarget(value, 1, name, comma);
    else {
      lines.push({
        depth: 1,
        id: `entry-${key}`,
        text: `${name}${preview(value)}${comma}`,
        tone: "context",
      });
    }
  }
  if (isMissing && at >= to) lines.push(missing);
  if (to < entries.length) {
    lines.push({
      depth: 1,
      hidden: entries.length - to,
      id: "below",
      text: "",
      tone: "more",
    });
  }
  lines.push({
    depth: 0,
    id: "close",
    text: isList ? "]" : "}",
    tone: "context",
  });

  return lines;
};

const MAX_INLINE = 40;

/** A scalar short enough for a sentence, as JSON prints it. */
export const inlineJson = (value: JsonDiffValue | undefined) => {
  if (value === undefined || isContainer(value)) return null;
  if (typeof value === "string" && value.length > MAX_INLINE) return null;

  return JSON.stringify(value);
};
