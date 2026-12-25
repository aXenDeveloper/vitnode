import type { Context } from "hono";

import type { Db } from "./viewer";

/**
 * The same context reading through `db`, with nothing remembered yet. Pass the
 * transaction inside one: a helper that took `c.get("db")` there would wait for
 * a second connection while holding the first. Pass `c.get("db")` in a job or a
 * socket handler, whose context outlives what it remembered of roles.
 */
export const contextOn = (c: Context, db: Db): Context =>
  new Proxy(c, {
    get(target, property) {
      if (property === "get") {
        return (key: string) =>
          key === "db" ? db : (target.get as (name: string) => unknown)(key);
      }
      const value: unknown = Reflect.get(target, property, target);

      return typeof value === "function" ? value.bind(target) : value;
    },
  });
