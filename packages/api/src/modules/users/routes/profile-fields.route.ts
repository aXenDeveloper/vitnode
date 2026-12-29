import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_users } from "@/database/users";
import { findOpenAccountDeletion } from "@/lib/account-deletion/requests";
import { setPageCacheTags } from "@/lib/page-cache";
import {
  isProfileNameKey,
  PROFILE_NAME_KEYS,
  profileFieldCategorySchema,
} from "@/lib/profile-fields/contract";
import {
  memberProfileFieldForm,
  profileFieldFormSchema,
} from "@/lib/profile-fields/form";
import { profileFieldsRevision } from "@/lib/profile-fields/policy";
import {
  profileFieldDisplaySchema,
  projectProfileFields,
} from "@/lib/profile-fields/projection";
import {
  memberProfileFieldFacts,
  PROFILE_FIELDS_PAGE_CACHE_TAG,
  profileFieldsUserPageCacheTag,
  readProfileFieldDefinitions,
  readProfileFieldLayout,
  readStoredProfileFieldValues,
} from "@/lib/profile-fields/service.server";
import { isBlockedByMember } from "@/lib/user-blocks/server";
import { getUserRoleIds } from "@/lib/user-roles";
import { json } from "@/modules/openapi";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

const userParams = z.object({
  userId: z.coerce.number().int().positive().openapi({ example: 1 }),
});

const fieldsResponse = json(
  z.object({ fields: z.array(profileFieldDisplaySchema) }),
  "Answers the viewer may see, in field order",
);

const notFound = json(z.object({ error: z.string() }), "User not found");

/** The profile's member, unless they are missing or leaving and `viewerId` isn't them. */
const findProfileMember = async (
  c: Parameters<typeof findOpenAccountDeletion>[0],
  userId: number,
  viewerId: null | number,
) => {
  const [member] = await c
    .get("db")
    .select({ id: core_users.id, roleId: core_users.roleId })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!member) return null;
  if (viewerId !== member.id && (await findOpenAccountDeletion(c, member.id))) {
    return null;
  }

  return member;
};

export const myProfileFieldsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The signed-in member's own custom profile fields: what they may fill in or only read, their stored answers and the revision to send back with `PATCH /me`. Private.",
    path: "/me/profile-fields",
    responses: {
      200: json(
        profileFieldFormSchema.extend({
          builtIn: z.array(
            z.object({
              key: z.enum(PROFILE_NAME_KEYS),
              category: profileFieldCategorySchema,
              position: z.number().int(),
              id: z.number().int(),
            }),
          ),
        }),
        "The member's custom fields",
      ),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));

    const db = c.get("db");
    const [layout, stored, facts] = await Promise.all([
      readProfileFieldLayout(db),
      readStoredProfileFieldValues(db, user.id),
      memberProfileFieldFacts(c, user),
    ]);
    const definitions = layout.filter(field => !isProfileNameKey(field.key));
    const enabled = c.get("core").personalInformationFields;
    const builtIn = layout.flatMap(({ key, category, position, id }) =>
      isProfileNameKey(key) && enabled[key] && facts.canEditPersonalInfo
        ? [{ key, category, position, id }]
        : [],
    );
    c.header("Cache-Control", "private, no-store");

    return c.json(
      {
        builtIn,
        fields: memberProfileFieldForm({
          canEditPersonalInfo: facts.canEditPersonalInfo,
          definitions,
          memberRoleIds: facts.roleIds,
          stored,
        }),
        revision: profileFieldsRevision(definitions),
      },
      200,
    );
  },
});

export const publicProfileFieldsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "A member's custom profile answers shown to everyone, guests included. Never depends on who asks, so shared caches and server-rendered pages may hold it. Signed-in viewers fetch the rest from `/profile-fields/{userId}/viewer`.",
    path: "/profile-fields/{userId}",
    request: { params: userParams },
    responses: { 200: fieldsResponse, 404: notFound },
  },
  handler: async c => {
    const { userId } = c.req.valid("param");
    // Viewer-independent on purpose: no `c.get("user")` past this point.
    const member = await findProfileMember(c, userId, null);
    if (!member) return c.json({ error: "User not found" }, 404);

    const db = c.get("db");
    const [definitions, stored, roleIds] = await Promise.all([
      readProfileFieldDefinitions(db),
      readStoredProfileFieldValues(db, member.id),
      getUserRoleIds(c, member),
    ]);
    setPageCacheTags(c, [
      PROFILE_FIELDS_PAGE_CACHE_TAG,
      profileFieldsUserPageCacheTag(member.id),
    ]);

    return c.json(
      {
        fields: projectProfileFields({
          definitions,
          memberRoleIds: roleIds,
          stored,
          viewer: "guest",
        }),
      },
      200,
    );
  },
});

export const viewerProfileFieldsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "A member's custom profile answers the signed-in viewer may see beyond the public ones: members-only answers, and the member's own owner-only answers when viewing their own profile. Empty for a viewer the member blocked. Private, never cached.",
    path: "/profile-fields/{userId}/viewer",
    request: { params: userParams },
    responses: {
      200: fieldsResponse,
      401: { description: "Not signed in" },
      404: notFound,
    },
  },
  handler: async c => {
    const viewer = c.get("user");
    if (!viewer) throw new HTTPException(401, { message: "Unauthorized" });
    const { userId } = c.req.valid("param");
    const member = await findProfileMember(c, userId, viewer.id);
    if (!member) return c.json({ error: "User not found" }, 404);

    c.header("Cache-Control", "private, no-store");
    if (
      await isBlockedByMember(c, { memberId: member.id, viewerId: viewer.id })
    ) {
      return c.json({ fields: [] }, 200);
    }

    const db = c.get("db");
    const [definitions, stored, roleIds] = await Promise.all([
      readProfileFieldDefinitions(db),
      readStoredProfileFieldValues(db, member.id),
      getUserRoleIds(c, member),
    ]);

    return c.json(
      {
        fields: projectProfileFields({
          definitions,
          memberRoleIds: roleIds,
          stored,
          viewer: viewer.id === member.id ? "owner" : "member",
        }).filter(field => field.audience !== "public"),
      },
      200,
    );
  },
});
