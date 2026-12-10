import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import type { PersonalInformationFields } from "@/lib/user-personal-information";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import { PERSONAL_INFORMATION_FIELDS } from "@/lib/user-personal-information";
import { loadUserRoles } from "@/lib/user-roles";

export interface PersonalInfoPolicy {
  canEdit: boolean;
  fields: PersonalInformationFields;
}

export const zodPersonalInfoPolicy = z.object({
  canEdit: z.boolean(),
  fields: z.object({
    firstName: z.boolean(),
    lastName: z.boolean(),
    phone: z.boolean(),
    headline: z.boolean(),
    showRealName: z.boolean(),
  }),
});

export interface RolePersonalInfoLimits {
  allowEditPersonalInfo: boolean;
}

export const effectivePersonalInfoPolicy = (
  roles: readonly RolePersonalInfoLimits[],
  fields: PersonalInformationFields,
): PersonalInfoPolicy => ({
  canEdit:
    roles.length > 0 &&
    roles.every(role => role.allowEditPersonalInfo) &&
    PERSONAL_INFORMATION_FIELDS.some(field => fields[field]),
  fields,
});

export const resolvePersonalInfoPolicy = async (
  c: Context<EnvVitNode>,
  user: { id: number; roleId: number },
): Promise<PersonalInfoPolicy> => {
  const roles = await loadUserRoles(c, user);

  return effectivePersonalInfoPolicy(
    roles,
    c.get("core").personalInformationFields,
  );
};
