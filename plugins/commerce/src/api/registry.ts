import type { SQL, SQLWrapper } from "drizzle-orm";
import type { z } from "zod";

import type { Quote } from "../schemas";
import type { Ctx, Db } from "./common";
import type { Preflight } from "./orders";
/** A single durable action. Its key is stable across worker retries. */
export interface Operation {
  item: Quote;
  key: string;
  userId: number;
}
/** Server-only fulfillment integration registered when the host enables the plugin. */
export interface Handler {
  /** Explicit opt-in. Match only publicly discoverable sources. */
  publicListing?: (source: SQLWrapper) => SQL;
  /** Optional catalog guard checked before publication. */
  available?: (db: Db, source: string) => Promise<boolean>;
  /** Enable member refunds only for reversible, single-action orders. */
  autoRefund?: {
    /** Release the hold on definitive provider failure. Must be idempotent. */
    cancel: (tx: Db, op: Operation) => Promise<void>;
    /** Lock and check the effect, then suspend its use inside the payment transaction. */
    reserve: (tx: Db, op: Operation) => Promise<boolean>;
  };
  /** Same-site destination where the member can use a fulfilled order. */
  accessPath?: string;
  check: Preflight;
  execute: (c: Ctx, op: Operation) => Promise<string>;
  name: string;
  owner: string;
  reverse?: (c: Ctx, op: Operation) => Promise<boolean>;
  schema: z.ZodType;
  type: string;
  version: number;
}
export const registry = (handlers: Handler[]) => {
  const entries = new Map<string, Handler>();
  for (const h of handlers) {
    const key = [h.owner, h.type, h.version, h.name].join(":");
    if (entries.has(key)) throw new Error("Duplicate action " + key);
    entries.set(key, h);
  }
  const plan = (source: string) =>
    [...entries.keys()].filter(key =>
      key.startsWith(source.split(":").slice(0, 2).join(":") + ":1:"),
    );
  const available = async (db: Db, source: string) => {
    const steps = plan(source);
    for (const key of steps) {
      const handler = entries.get(key);
      if (
        !handler ||
        (handler.available && !(await handler.available(db, source)))
      )
        return false;
    }
    return steps.length > 0;
  };
  const allowed: Preflight = async (db, id, item) => {
    const steps = plan(item.source);
    for (const key of steps) {
      const h = entries.get(key);
      if (
        !h ||
        !h.schema.safeParse(item).success ||
        !(await h.check(db, id, item))
      )
        return false;
    }
    return steps.length > 0;
  };
  return { entries, plan, allowed, available };
};
export const executeAction = async (
  h: Handler | undefined,
  c: Ctx,
  op: Operation,
) => {
  if (!h || !h.schema.safeParse(op.item).success)
    throw new Error("Unknown operation");
  return h.execute(c, op);
};

/** Multiple independent actions require a staff decision on any correction. */
export const selfService = (
  entries: Map<string, Handler>,
  actions: string[],
) => {
  const h =
    actions.length === 1 && actions[0] ? entries.get(actions[0]) : undefined;
  return h?.reverse ? h.autoRefund : undefined;
};
