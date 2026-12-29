import type {
  ProfileFieldOption,
  ProfileFieldSettings,
  ProfileFieldSettingsInput,
  ProfileFieldType,
} from "./contract";

import { PROFILE_FIELD_LIMITS } from "./contract";

/** Why a definition's per-type options were refused. */
export type ProfileFieldSettingsError =
  | "duplicate_option"
  | "invalid_range"
  | "max_length_too_large"
  | "options_required";

export type ProfileFieldSettingsResult =
  | { error: ProfileFieldSettingsError; ok: false }
  | {
      ok: true;
      /** Choices the previous settings had and these drop. */
      removedOptionIds: string[];
      settings: ProfileFieldSettings;
    };

/** Whether `type` stores option ids. */
export const isChoiceProfileField = (type: ProfileFieldType): boolean =>
  type === "select" || type === "multiselect";

/**
 * Keeps only the options `type` uses, fills defaults, assigns ids to new
 * choices and checks bounds. `previous` is the stored settings when editing.
 * Universal.
 */
export const normalizeProfileFieldSettings = (
  type: ProfileFieldType,
  input: ProfileFieldSettingsInput,
  {
    newOptionId,
    previous,
  }: { newOptionId: () => string; previous?: ProfileFieldSettings },
): ProfileFieldSettingsResult => {
  const fail = (error: ProfileFieldSettingsError) => ({
    error,
    ok: false as const,
  });

  switch (type) {
    case "checkbox":
    case "url": {
      return { ok: true, removedOptionIds: [], settings: {} };
    }
    case "date": {
      const minDate = input.minDate ?? null;
      const maxDate = input.maxDate ?? null;
      if (minDate !== null && maxDate !== null && minDate > maxDate) {
        return fail("invalid_range");
      }

      return { ok: true, removedOptionIds: [], settings: { maxDate, minDate } };
    }
    case "integer": {
      const minValue = input.minValue ?? null;
      const maxValue = input.maxValue ?? null;
      if (minValue !== null && maxValue !== null && minValue > maxValue) {
        return fail("invalid_range");
      }

      return {
        ok: true,
        removedOptionIds: [],
        settings: { maxValue, minValue },
      };
    }
    case "multiselect":
    case "select": {
      const options: ProfileFieldOption[] = (input.options ?? []).map(
        option => ({
          archived: option.archived ?? false,
          id: option.id ?? newOptionId(),
          label: option.label,
        }),
      );
      if (new Set(options.map(option => option.id)).size !== options.length) {
        return fail("duplicate_option");
      }
      if (!options.some(option => !option.archived)) {
        return fail("options_required");
      }
      const kept = new Set(options.map(option => option.id));
      const removedOptionIds = (previous?.options ?? [])
        .map(option => option.id)
        .filter(id => !kept.has(id));

      return {
        ok: true,
        removedOptionIds,
        settings:
          type === "multiselect" && input.maxSelections !== undefined
            ? { maxSelections: input.maxSelections, options }
            : { options },
      };
    }
    case "text":
    case "textarea": {
      const ceiling =
        type === "text"
          ? PROFILE_FIELD_LIMITS.textMaxLength
          : PROFILE_FIELD_LIMITS.textareaMaxLength;
      const maxLength =
        input.maxLength ??
        (type === "text"
          ? PROFILE_FIELD_LIMITS.textDefaultMaxLength
          : PROFILE_FIELD_LIMITS.textareaDefaultMaxLength);
      if (maxLength > ceiling) return fail("max_length_too_large");

      return { ok: true, removedOptionIds: [], settings: { maxLength } };
    }
  }
};

/**
 * Whether a field may switch type. Unused fields may become anything; a used
 * one only from short to multiline text, which every stored answer already
 * satisfies. Anything else needs a new field.
 */
export const canChangeProfileFieldType = ({
  from,
  hasAnswers,
  to,
}: {
  from: ProfileFieldType;
  hasAnswers: boolean;
  to: ProfileFieldType;
}): boolean =>
  from === to || !hasAnswers || (from === "text" && to === "textarea");
