import type { Context } from "hono";

/**
 * `c` with another database behind `c.get("db")`, usually a transaction, so
 * reads that only take a context see what it wrote. Everything a request
 * remembers, such as roles and access rules, is read again. Server-only.
 */
export const withDatabase = (
  c: Context,
  db: Omit<Context["var"]["db"], "$client">,
): Context =>
  new Proxy(c, {
    get(target, property) {
      if (property === "get") {
        return (key: string) =>
          key === "db" ? db : (target.get as (k: string) => unknown)(key);
      }
      const value: unknown = Reflect.get(target, property, target);

      return typeof value === "function" ? value.bind(target) : value;
    },
  });
