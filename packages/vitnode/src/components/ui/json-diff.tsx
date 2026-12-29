import { FileTextIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";

import { EmptyMessage } from "./empty";

/** A parsed JSON value. Use plain objects, finite numbers and dense arrays. */
export type JsonDiffValue =
  | boolean
  | null
  | number
  | string
  | readonly JsonDiffValue[]
  | { readonly [key: string]: JsonDiffValue | undefined };

interface Change {
  after: JsonDiffValue | undefined;
  before: JsonDiffValue | undefined;
  path: string;
}

const child = (value: object, key: string): JsonDiffValue | undefined =>
  Object.hasOwn(value, key)
    ? (value as Record<string, JsonDiffValue>)[key]
    : undefined;

const changesOf = (original: JsonDiffValue, updated: JsonDiffValue) => {
  const changes: Change[] = [];

  const visit = ({ before, after, path }: Change) => {
    if (before === after) return;

    if (
      before !== null &&
      after !== null &&
      typeof before === "object" &&
      typeof after === "object" &&
      Array.isArray(before) === Array.isArray(after)
    ) {
      const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
      for (const key of keys) {
        const segment = Array.isArray(before)
          ? `[${key}]`
          : /^[a-zA-Z_$][\w$]*$/.test(key)
            ? `.${key}`
            : `[${JSON.stringify(key)}]`;
        visit({
          after: child(after, key),
          before: child(before, key),
          path: path + segment,
        });
      }

      return;
    }

    changes.push({ after, before, path });
  };

  visit({ after: updated, before: original, path: "$" });

  return changes;
};

/**
 * Shows only changed JSON paths. Compares object keys independently of order
 * and arrays by index. Pass only data the reader may see in both snapshots.
 * @example
 * <JsonDiff before={{ limit: 5 }} after={{ limit: 10 }}
 *   labels={{ before: "Saved", after: "Draft", empty: "No changes" }} />
 */
export const JsonDiff = ({
  after,
  before,
  className,
  labels,
}: {
  /** New snapshot. */
  after: JsonDiffValue;
  /** Original snapshot. */
  before: JsonDiffValue;
  /** Additional classes on the outer element. */
  className?: string;
  /** Localized labels for each side and the unchanged state. */
  labels: { after: string; before: string; empty: string };
}) => {
  const changes = changesOf(before, after);

  return (
    <div
      className={cn(
        "bg-card text-card-foreground min-w-0 overflow-hidden rounded-xl border text-sm leading-relaxed",
        className,
      )}
      data-slot="json-diff"
    >
      {changes.length === 0 ? (
        <EmptyMessage
          illustration="document"
          icon={<FileTextIcon aria-hidden weight="duotone" />}
        >
          {labels.empty}
        </EmptyMessage>
      ) : (
        <dl className="divide-y">
          {changes.map(change => (
            <div key={change.path}>
              <dt
                className="px-3 py-2 font-mono font-medium wrap-anywhere"
                dir="ltr"
              >
                {change.path}
              </dt>
              {(["before", "after"] as const).map(side =>
                change[side] === undefined ? null : (
                  <dd
                    className={cn(
                      "text-foreground flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2",
                      side === "before"
                        ? "bg-destructive-soft"
                        : "bg-success-soft",
                    )}
                    key={side}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <span
                        aria-hidden="true"
                        className={
                          side === "before"
                            ? "text-destructive"
                            : "text-success"
                        }
                      >
                        {side === "before" ? "−" : "+"}
                      </span>
                      {labels[side]}
                    </span>
                    <code
                      className="min-w-0 flex-auto wrap-anywhere whitespace-pre-wrap"
                      dir="ltr"
                    >
                      {JSON.stringify(change[side], null, 2)}
                    </code>
                  </dd>
                ),
              )}
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};
