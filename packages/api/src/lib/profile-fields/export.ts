import type { MultiLangValue } from "@/lib/helpers/multi-lang";

import { resolveLangValue } from "@/lib/helpers/lang-value";

import type { ProfileFieldSettings, ProfileFieldValue } from "./contract";

/**
 * Custom profile answers for the member's data export: machine-stable keys,
 * the label and chosen options in the member's language, and who could see
 * each answer. Staff-only fields, and answers saved while a field was
 * staff-only, are staff records and are left out, like moderator notes.
 * Server-side.
 */
export const exportProfileFieldAnswers = (
  rows: readonly {
    /** The audience the answer was saved under. */
    audience: string;
    /** The field's current audience; staff-only fields are left out. */
    fieldAudience: string;
    key: string;
    label: MultiLangValue;
    settings: ProfileFieldSettings;
    status: string;
    type: string;
    updatedAt: Date;
    value: ProfileFieldValue;
  }[],
  locale = "en",
) =>
  Object.fromEntries(
    rows
      .filter(row => row.fieldAudience !== "staff" && row.audience !== "staff")
      .map(row => {
        const ids = Array.isArray(row.value)
          ? row.value
          : row.type === "select" && typeof row.value === "string"
            ? [row.value]
            : null;
        const options = row.settings.options ?? [];

        return [
          row.key,
          {
            label: resolveLangValue(row.label, { locale }),
            type: row.type,
            value: row.value,
            ...(ids
              ? {
                  choices: ids.map(id =>
                    resolveLangValue(
                      options.find(option => option.id === id)?.label ?? id,
                      { locale },
                    ),
                  ),
                }
              : {}),
            visibleTo: row.audience,
            fieldStatus: row.status,
            updatedAt: row.updatedAt.toISOString(),
          },
        ];
      }),
  );
