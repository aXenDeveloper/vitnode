import type {
  ProfileFieldDefinition,
  ProfileFieldOption,
  ProfileFieldValue,
  ProfileFieldValueError,
} from "./contract";

import { isProfileFieldDate, PROFILE_FIELD_LIMITS } from "./contract";

/** A checked answer: the value to store (`null` clears it) or why it failed. */
export type ProfileFieldValueResult =
  | { error: ProfileFieldValueError; ok: false }
  | { ok: true; value: null | ProfileFieldValue };

const fail = (error: ProfileFieldValueError): ProfileFieldValueResult => ({
  error,
  ok: false,
});

const ok = (value: null | ProfileFieldValue): ProfileFieldValueResult => ({
  ok: true,
  value,
});

// C0 controls and DEL, except tab and line feed (kept in multiline text).
// oxlint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B-\u001F\u007F]/;
const WEB_SCHEMES = new Set(["http:", "https:"]);

/** The longest answer a text or multiline field accepts. */
export const profileFieldMaxLength = (
  definition: Pick<ProfileFieldDefinition, "settings" | "type">,
): number => {
  if (definition.type === "url") return PROFILE_FIELD_LIMITS.urlMaxLength;
  if (definition.type === "textarea") {
    return Math.min(
      definition.settings.maxLength ??
        PROFILE_FIELD_LIMITS.textareaDefaultMaxLength,
      PROFILE_FIELD_LIMITS.textareaMaxLength,
    );
  }

  return Math.min(
    definition.settings.maxLength ?? PROFILE_FIELD_LIMITS.textDefaultMaxLength,
    PROFILE_FIELD_LIMITS.textMaxLength,
  );
};

/** Whether `value` is no answer: missing, blank text or no selection. A `false` checkbox and `0` are answers. */
export const isEmptyProfileFieldValue = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

const optionsOf = (
  definition: Pick<ProfileFieldDefinition, "settings">,
): ProfileFieldOption[] => definition.settings.options ?? [];

const heldOptionIds = (previous: unknown): Set<string> => {
  if (typeof previous === "string") return new Set([previous]);
  if (Array.isArray(previous)) {
    return new Set(previous.filter(item => typeof item === "string"));
  }

  return new Set();
};

/**
 * An archived choice is accepted only when the stored answer already holds
 * it, so resaving keeps history without letting anyone pick it anew.
 */
const checkOption = (
  definition: Pick<ProfileFieldDefinition, "settings">,
  id: string,
  held: Set<string>,
): null | ProfileFieldValueError => {
  const option = optionsOf(definition).find(item => item.id === id);
  if (!option) return "unknown_option";
  if (option.archived && !held.has(id)) return "archived_option";

  return null;
};

const checkText = (
  definition: Pick<ProfileFieldDefinition, "settings" | "type">,
  raw: string,
): ProfileFieldValueResult => {
  const multiline = definition.type === "textarea";
  const text = (multiline ? raw.replaceAll("\r\n", "\n") : raw).trim();
  if (text === "") return ok(null);
  if (CONTROL_CHARACTERS.test(text) || (!multiline && /[\n\t]/.test(text))) {
    return fail("invalid_text");
  }
  if (text.length > profileFieldMaxLength(definition)) return fail("too_long");

  return ok(text);
};

const checkUrl = (raw: string): ProfileFieldValueResult => {
  const text = raw.trim();
  if (text === "") return ok(null);
  if (text.length > PROFILE_FIELD_LIMITS.urlMaxLength) return fail("too_long");

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return fail("invalid_url");
  }
  if (
    !WEB_SCHEMES.has(url.protocol) ||
    url.hostname === "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return fail("invalid_url");
  }

  return ok(url.href);
};

/**
 * Checks and normalizes one answer against its definition. Shared by the
 * member form, the member and staff write routes. `previous` is the stored
 * answer, which lets an archived choice stay selected. Blank text, `null` and
 * an empty selection clear the answer (`value: null`); `false` and `0` are
 * kept. Required-ness is checked by the caller, which knows who is writing.
 * Universal.
 *
 * @example
 * ```ts
 * const result = validateProfileFieldValue(definition, "https://example.com");
 * if (!result.ok) console.log(result.error); // "invalid_url", ...
 * ```
 */
export const validateProfileFieldValue = (
  definition: Pick<ProfileFieldDefinition, "settings" | "type">,
  raw: unknown,
  { previous }: { previous?: unknown } = {},
): ProfileFieldValueResult => {
  if (raw === null || raw === undefined) return ok(null);

  switch (definition.type) {
    case "checkbox": {
      return typeof raw === "boolean" ? ok(raw) : fail("invalid_type");
    }
    case "date": {
      if (typeof raw !== "string") return fail("invalid_type");
      const day = raw.trim();
      if (day === "") return ok(null);
      if (!isProfileFieldDate(day)) return fail("invalid_date");
      // `YYYY-MM-DD` strings compare in calendar order; no time zone involved.
      const { maxDate, minDate } = definition.settings;
      if ((minDate && day < minDate) || (maxDate && day > maxDate)) {
        return fail("out_of_range");
      }

      return ok(day);
    }
    case "integer": {
      if (typeof raw === "string" && raw.trim() === "") return ok(null);
      if (typeof raw !== "number" || !Number.isSafeInteger(raw)) {
        return fail("invalid_type");
      }
      const min =
        definition.settings.minValue ?? PROFILE_FIELD_LIMITS.integerMin;
      const max =
        definition.settings.maxValue ?? PROFILE_FIELD_LIMITS.integerMax;

      return raw < min || raw > max ? fail("out_of_range") : ok(raw);
    }
    case "multiselect": {
      if (!Array.isArray(raw) || raw.some(item => typeof item !== "string")) {
        return fail("invalid_type");
      }
      const ids = raw as string[];
      if (ids.length === 0) return ok(null);
      if (new Set(ids).size !== ids.length) return fail("duplicate_option");
      const limit =
        definition.settings.maxSelections ?? PROFILE_FIELD_LIMITS.maxOptions;
      if (ids.length > limit) return fail("too_many_selections");
      const held = heldOptionIds(previous);
      const problem = ids
        .map(id => checkOption(definition, id, held))
        .find(item => item !== null);
      if (problem) return fail(problem);
      // Stored in the definition's option order, not the order clicked.
      const order = optionsOf(definition).map(option => option.id);

      return ok([...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
    }
    case "select": {
      if (typeof raw !== "string") return fail("invalid_type");
      if (raw === "") return ok(null);
      const problem = checkOption(definition, raw, heldOptionIds(previous));

      return problem ? fail(problem) : ok(raw);
    }
    case "text":
    case "textarea": {
      return typeof raw === "string"
        ? checkText(definition, raw)
        : fail("invalid_type");
    }
    case "url": {
      return typeof raw === "string" ? checkUrl(raw) : fail("invalid_type");
    }
  }
};
