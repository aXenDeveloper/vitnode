import { z } from "zod";

export type ContentTextFormat =
  | "currency"
  | "email"
  | "phone"
  | "url"
  | "version";

const versionNumber = "(?:0|[1-9][0-9]*)";
const prerelease = "(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][A-Za-z0-9-]*)";
const version = new RegExp(
  "^" +
    [versionNumber, versionNumber, versionNumber].join("\\.") +
    "(?:-" +
    prerelease +
    "(?:\\." +
    prerelease +
    ")*)?" +
    "(?:\\+[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*)?$",
);

/** Formats for the ordinary text controls and the server's write schemas. */
export const contentTextFormats = {
  currency: z.string().regex(/^[A-Z]{3}$/),
  email: z.email().max(254),
  phone: z.e164(),
  url: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .refine(value => {
      try {
        const parsed = new URL(value);
        return value.trim() === value && !parsed.username && !parsed.password;
      } catch {
        return false;
      }
    }),
  version: z.string().max(128).regex(version),
} satisfies Record<ContentTextFormat, z.ZodType>;

export const isOrderedDateRange = (value: Record<string, unknown>) =>
  typeof value.start === "string" &&
  typeof value.end === "string" &&
  Date.parse(value.end) >= Date.parse(value.start);
