import type {
  ProfileFieldAudience,
  ProfileFieldDefinition,
  ProfileFieldError,
  ProfileFieldsWrite,
  ProfileFieldValue,
} from "./contract";

import {
  canViewProfileFieldAudience,
  narrowerProfileFieldAudience,
} from "./policy";
import { isEmptyProfileFieldValue, validateProfileFieldValue } from "./values";

/** A stored answer with the audience it was saved under. */
export interface StoredProfileFieldValue {
  audience: ProfileFieldAudience;
  value: ProfileFieldValue;
}

/**
 * The stored answers without the ones saved for staff only. Those are notes
 * about the member: opening the field to them later does not show them. Pure.
 */
export const answersShownToMember = (
  stored: ReadonlyMap<number, StoredProfileFieldValue>,
): Map<number, StoredProfileFieldValue> =>
  new Map(
    [...stored].filter(([, answer]) =>
      canViewProfileFieldAudience("owner", answer.audience),
    ),
  );

/** What one write changes, once every answer passed. */
export interface ProfileFieldWritePlan {
  /** Every field id whose stored answer or audience changes. */
  changedFieldIds: number[];
  /** Answers to remove. */
  deletes: number[];
  /** Answers to insert or replace. */
  upserts: {
    audience: ProfileFieldAudience;
    fieldId: number;
    value: ProfileFieldValue;
  }[];
}

export type ProfileFieldWriteResult =
  | { errors: ProfileFieldError[]; ok: false }
  | { ok: true; plan: ProfileFieldWritePlan };

/** Who writes: the member on their own account, or authorized staff. */
export type ProfileFieldWriter = "member" | "staff";

const sameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Checks a whole write before anything is stored, so it applies atomically or
 * not at all. The caller decides, from server-side facts only, which fields
 * the writer may change (`canWrite`) and which must hold an answer
 * (`isRequired`, members only). Omitted fields keep their answer; `null` or a
 * blank value clears it unless the field is required for a member. Members
 * may also confirm a widened audience for stored answers (`confirmAudience`).
 * For a member, an answer saved for staff only counts as absent: it neither
 * satisfies `isRequired` nor can be confirmed, and their own answer replaces
 * it. Universal.
 */
export const planProfileFieldWrite = ({
  canRead,
  canWrite,
  definitions,
  isRequired,
  stored: allStored,
  write,
  writer,
}: {
  /** Whether the writer may see the field, for audience confirmations. */
  canRead: (definition: ProfileFieldDefinition) => boolean;
  canWrite: (definition: ProfileFieldDefinition) => boolean;
  definitions: readonly ProfileFieldDefinition[];
  isRequired: (definition: ProfileFieldDefinition) => boolean;
  stored: ReadonlyMap<number, StoredProfileFieldValue>;
  write: Pick<ProfileFieldsWrite, "confirmAudience" | "values">;
  writer: ProfileFieldWriter;
}): ProfileFieldWriteResult => {
  const stored =
    writer === "member" ? answersShownToMember(allStored) : allStored;
  const byId = new Map(definitions.map(item => [item.id, item]));
  const errors: ProfileFieldError[] = [];
  const next = new Map<number, null | ProfileFieldValue>();

  for (const [rawId, raw] of Object.entries(write.values)) {
    const fieldId = Number(rawId);
    const definition = byId.get(fieldId);
    if (!definition) {
      errors.push({ code: "unknown_field", fieldId });
      continue;
    }
    if (!canWrite(definition)) {
      errors.push({ code: "not_editable", fieldId });
      continue;
    }
    const result = validateProfileFieldValue(definition, raw, {
      previous: stored.get(fieldId)?.value,
    });
    if (!result.ok) {
      errors.push({ code: result.error, fieldId });
      continue;
    }
    next.set(fieldId, result.value);
  }

  // Members save the custom section as a whole: every field required for them
  // must end up answered, whether this write touched it or not.
  if (writer === "member") {
    for (const definition of definitions) {
      if (!isRequired(definition)) continue;
      if (errors.some(error => error.fieldId === definition.id)) continue;
      const final = next.has(definition.id)
        ? next.get(definition.id)
        : stored.get(definition.id)?.value;
      if (isEmptyProfileFieldValue(final)) {
        errors.push({ code: "required", fieldId: definition.id });
      }
    }
  }

  const confirm = new Set<number>();
  for (const fieldId of write.confirmAudience ?? []) {
    const definition = byId.get(fieldId);
    if (confirm.has(fieldId)) {
      errors.push({ code: "duplicate_field", fieldId });
    } else if (!definition) {
      errors.push({ code: "unknown_field", fieldId });
    } else if (writer !== "member" || !canRead(definition)) {
      errors.push({ code: "not_editable", fieldId });
    } else {
      confirm.add(fieldId);
    }
  }

  if (errors.length > 0) return { errors, ok: false };

  const plan: ProfileFieldWritePlan = {
    changedFieldIds: [],
    deletes: [],
    upserts: [],
  };
  const touched = new Set([...next.keys(), ...confirm]);
  for (const fieldId of touched) {
    const definition = byId.get(fieldId);
    if (!definition) continue;
    const current = stored.get(fieldId);
    const value = next.has(fieldId) ? next.get(fieldId) : current?.value;

    if (value === null || value === undefined) {
      if (current) {
        plan.deletes.push(fieldId);
        plan.changedFieldIds.push(fieldId);
      }
      continue;
    }

    const unchanged = current !== undefined && sameValue(current.value, value);
    // Staff resending an answer they did not change leaves it as it was saved.
    if (unchanged && writer === "staff") continue;

    // A member answering or confirming publishes to the field's audience as
    // the form showed it. Staff never widen what the member agreed to, and
    // what they write stays as narrow as the field is now.
    const audience =
      writer === "member" || !current
        ? definition.audience
        : narrowerProfileFieldAudience(definition.audience, current.audience);

    if (unchanged && current.audience === audience) continue;
    plan.upserts.push({ audience, fieldId, value });
    plan.changedFieldIds.push(fieldId);
  }
  plan.changedFieldIds.sort((a, b) => a - b);

  return { ok: true, plan };
};
