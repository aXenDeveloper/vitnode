import type { z } from "zod";

import type { Quote } from "../schemas";
import type { Ctx } from "./common";
import type { Preflight } from "./orders";
export interface Operation {
  item: Quote;
  key: string;
  userId: number;
}
export interface Handler {
  check: Preflight;
  execute: (c: Ctx, op: Operation) => Promise<string>;
  name: string;
  owner: string;
  reverse?: (c: Ctx, op: Operation) => Promise<boolean>;
  schema: z.ZodType<Quote>;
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
  return { entries, plan, allowed };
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
