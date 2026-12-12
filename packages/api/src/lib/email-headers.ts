import { HTTPException } from "hono/http-exception";
import { z } from "zod";

/** An RFC 5322 field name: printable ASCII without spaces or a colon. */
const HEADER_NAME = /^[!-9;-~]+$/;
const LINE_BREAK = /[\r\n]/;

/** Extra email headers as the `send-email` queue task stores them. */
export const zodEmailHeaders = z.record(
  z.string().max(100).regex(HEADER_NAME),
  z
    .string()
    .max(2000)
    .refine(value => !LINE_BREAK.test(value)),
);

/**
 * Refuses headers that could inject more headers into the message: names
 * outside RFC 5322 and values with a line break.
 *
 * @throws `HTTPException(400)` for the first unsafe header.
 */
export const assertSafeEmailHeaders = (
  headers: Record<string, string>,
): void => {
  for (const [name, value] of Object.entries(headers)) {
    if (!HEADER_NAME.test(name) || LINE_BREAK.test(value)) {
      throw new HTTPException(400, {
        message: `Unsafe email header "${name.slice(0, 100)}"`,
      });
    }
  }
};
