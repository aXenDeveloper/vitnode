import type { Context } from "hono";

import { inArray } from "drizzle-orm";
import { z } from "zod";

import { core_languages } from "@/database/languages";

const CONTROL_CHARACTERS = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;

/** A name or description of another system, as trimmed plain text. */
export const zodImportedText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine(
      value => !CONTROL_CHARACTERS.test(value),
      "has control or text-direction characters",
    );

/** A moment to store. An ISO date with an earlier year can't be cast back to a `timestamp`. */
export const zodImportedDate = z
  .date()
  .min(new Date("0001-01-01T00:00:00.000Z"));

/** {@link zodImportedDate} of something that has happened already. */
export const zodImportedPastDate = zodImportedDate.refine(
  date => date.getTime() <= Date.now(),
  "is in the future",
);

/**
 * The first thing wrong with an import's input. `field` is the dotted path of
 * the key, empty for the input itself, and `unknownKey` says that the schema
 * doesn't have it. `message` never quotes the value.
 */
export const importInputIssue = ({
  issues: [issue],
}: z.ZodError): { field: string; message: string; unknownKey: boolean } => {
  const unknownKey = issue.code === "unrecognized_keys";

  return {
    field: [...issue.path, ...(unknownKey ? [issue.keys[0]] : [])]
      .map(String)
      .join("."),
    message: issue.message,
    unknownKey,
  };
};

export interface ImportLanguageProblem {
  code: "language_disabled" | "language_unknown";
  message: string;
}

/** Which of `codes` an import can't use, and why. Server-only. */
export const importLanguageProblems = async (
  c: Context,
  tx: Pick<Context["var"]["db"], "select">,
  codes: readonly string[],
): Promise<Map<string, ImportLanguageProblem>> => {
  const wanted = [...new Set(codes)];
  const rows = await tx
    .select({ code: core_languages.code })
    .from(core_languages)
    .where(inArray(core_languages.code, wanted));
  const known = new Set(rows.map(({ code }) => code));
  const disabled = new Set(
    (c.get("core")?.i18n?.locales ?? [])
      .filter(locale => locale.enabled === false)
      .map(locale => locale.code),
  );

  return new Map(
    wanted.flatMap((code): [string, ImportLanguageProblem][] => {
      if (!known.has(code)) {
        return [
          [
            code,
            {
              code: "language_unknown",
              message: `The app has no language "${code}".`,
            },
          ],
        ];
      }

      return disabled.has(code)
        ? [
            [
              code,
              {
                code: "language_disabled",
                message: `The app's config turns the language "${code}" off.`,
              },
            ],
          ]
        : [];
    }),
  );
};
