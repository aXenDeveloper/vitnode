import type { ProfileFieldAudience, ProfileFieldDefinition } from "./contract";

import { PROFILE_FIELD_AUDIENCES } from "./contract";

/** Wider audiences rank higher: `staff` 0 … `public` 3. */
export const profileFieldAudienceRank = (
  audience: ProfileFieldAudience,
): number =>
  PROFILE_FIELD_AUDIENCES.length -
  1 -
  PROFILE_FIELD_AUDIENCES.indexOf(audience);

/** The narrower of two audiences. */
export const narrowerProfileFieldAudience = (
  a: ProfileFieldAudience,
  b: ProfileFieldAudience,
): ProfileFieldAudience =>
  profileFieldAudienceRank(a) <= profileFieldAudienceRank(b) ? a : b;

/** Whether moving a field from `from` to `to` shows answers to more people. */
export const widensProfileFieldAudience = (
  from: ProfileFieldAudience,
  to: ProfileFieldAudience,
): boolean => profileFieldAudienceRank(to) > profileFieldAudienceRank(from);

/**
 * Who is looking: a guest, any other signed-in member, the member themself,
 * or staff reading in the AdminCP with `users:can_view_profile_fields`.
 */
export type ProfileFieldViewer = "guest" | "member" | "owner" | "staff";

const VIEWER_REACH: Record<ProfileFieldViewer, number> = {
  guest: profileFieldAudienceRank("public"),
  member: profileFieldAudienceRank("members"),
  owner: profileFieldAudienceRank("owner"),
  staff: profileFieldAudienceRank("staff"),
};

/**
 * The audience an answer is actually shown to. An answer saved while the field
 * was narrower stays that narrow until the member confirms the wider audience,
 * so widening a field never publishes old answers by itself.
 */
export const effectiveProfileFieldAudience = (
  definition: ProfileFieldAudience,
  savedUnder: ProfileFieldAudience,
): ProfileFieldAudience => narrowerProfileFieldAudience(definition, savedUnder);

/** Whether `viewer` may read an answer shown to `audience`. */
export const canViewProfileFieldAudience = (
  viewer: ProfileFieldViewer,
  audience: ProfileFieldAudience,
): boolean => profileFieldAudienceRank(audience) >= VIEWER_REACH[viewer];

/** The audiences `viewer` may read, widest first. */
export const profileFieldAudiencesFor = (
  viewer: ProfileFieldViewer,
): ProfileFieldAudience[] =>
  PROFILE_FIELD_AUDIENCES.filter(audience =>
    canViewProfileFieldAudience(viewer, audience),
  );

/** Whether the member's roles (primary and secondary) make them eligible. */
export const isEligibleForProfileField = (
  definition: Pick<ProfileFieldDefinition, "roleIds">,
  memberRoleIds: readonly number[],
): boolean =>
  definition.roleIds.length === 0 ||
  // A member has a handful of roles, so building a Set per field costs more.
  // react-doctor-disable-next-line react-doctor/js-set-map-lookups
  definition.roleIds.some(id => memberRoleIds.includes(id));

/**
 * How a field appears in the member's own form:
 * - `hidden`: not shown at all (not active, ineligible, or staff-only);
 * - `readonly`: shown with its answer, not editable (`reason` says why);
 * - `editable`: the member may write it.
 */
export type MemberProfileFieldAccess =
  | { mode: "editable" }
  | { mode: "hidden"; reason: "inactive" | "ineligible" | "staff_only" }
  | { mode: "readonly"; reason: "locked" | "staff_edits" };

/**
 * Resolves a member's access to one field from server-side facts only: the
 * definition, the member's role ids and the all-roles
 * `allowEditPersonalInfo` lock. The lock applies before role eligibility, and
 * a staff-only field is never shown or accepted. Universal.
 */
export const memberProfileFieldAccess = ({
  canEditPersonalInfo,
  definition,
  memberRoleIds,
}: {
  canEditPersonalInfo: boolean;
  definition: Pick<
    ProfileFieldDefinition,
    "audience" | "editableBy" | "roleIds" | "status"
  >;
  memberRoleIds: readonly number[];
}): MemberProfileFieldAccess => {
  if (definition.status !== "active") {
    return { mode: "hidden", reason: "inactive" };
  }
  if (definition.audience === "staff") {
    return { mode: "hidden", reason: "staff_only" };
  }
  if (!isEligibleForProfileField(definition, memberRoleIds)) {
    return { mode: "hidden", reason: "ineligible" };
  }
  if (definition.editableBy === "staff") {
    return { mode: "readonly", reason: "staff_edits" };
  }
  if (!canEditPersonalInfo) return { mode: "readonly", reason: "locked" };

  return { mode: "editable" };
};

/**
 * Whether a field must hold an answer when the member saves the custom
 * section: only when it is required and the member may actually edit it.
 */
export const isRequiredForMember = (
  definition: Pick<ProfileFieldDefinition, "required">,
  access: MemberProfileFieldAccess,
): boolean => definition.required && access.mode === "editable";

/**
 * A short fingerprint of every definition's id and version. Forms send it
 * back with a save; a different value means the definitions changed under
 * them. Reordering does not change it. Universal.
 */
export const profileFieldsRevision = (
  definitions: readonly Pick<ProfileFieldDefinition, "id" | "version">[],
): string => {
  const source = [...definitions]
    .sort((a, b) => a.id - b.id)
    .map(item => `${item.id}.${item.version}`)
    .join(",");
  // FNV-1a, 32-bit.
  let hash = 0x81_1c_9d_c5;
  for (let index = 0; index < source.length; index++) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01_00_01_93) >>> 0;
  }

  return `${definitions.length}-${hash.toString(16).padStart(8, "0")}`;
};
