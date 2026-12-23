import { z } from "zod";

import { buildRoute } from "@/builders";
import { getStaffFlags } from "@/lib/check-staff-permission";
import { resolveEditorUploadKinds } from "@/lib/editor-upload-policy";
import { resolveMentionPolicy } from "@/lib/mentions/policy";
import { needsMfaEnrollment } from "@/lib/mfa/policy.server";
import { findSanctions } from "@/lib/moderation/sanctions/load";
import { EDITOR_UPLOAD_KINDS } from "@/lib/shared/editor-uploads";
import { getNotificationState } from "@/models/notifications/inbox";
import {
  loadMemberLegalStatus,
  zodMemberLegalStatus,
} from "@/modules/legal/lib/status";
import { zodNotificationState } from "@/modules/notifications/notifications.schema";

export const sessionRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "get",
    description: "Verify session",
    path: "/session",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              translationModelConfigured: z
                .boolean()
                .optional()
                .describe(
                  "When false the app has no AI models and can skip the translation settings request",
                ),
              user: z
                .object({
                  id: z.number(),
                  email: z.string(),
                  name: z.string(),
                  nameCode: z.string(),
                  firstName: z.string().nullable(),
                  lastName: z.string().nullable(),
                  phone: z.string().nullable(),
                  headline: z.string().nullable(),
                  showRealName: z.boolean(),
                  hideOnlineStatus: z.boolean(),
                  timeZone: z.string().nullable(),
                  createdAt: z.date(),
                  newsletter: z.boolean(),
                  avatarColor: z.string(),
                  avatarUrl: z.string().nullable(),
                  coverUrl: z.string().nullable(),
                  emailVerified: z.boolean(),
                  roleId: z.number(),
                  birthday: z.date().nullable(),
                  isAdmin: z.boolean(),
                  isModerator: z.boolean(),
                  canMention: z
                    .boolean()
                    .describe("One of the user's roles may `@mention` members"),
                  editorUploadKinds: z
                    .array(z.enum(EDITOR_UPLOAD_KINDS))
                    .describe(
                      "What the user's roles let them upload into editors",
                    ),
                  notifications: zodNotificationState,
                })
                .nullable(),
              suspension: z
                .object({ endsAt: z.date().nullable() })
                .nullable()
                .optional()
                .describe(
                  "Set while the session's account is suspended; `user` is then `null`",
                ),
              restriction: z
                .object({
                  endsAt: z.date().nullable(),
                  type: z.enum(["content_approval", "posting_restriction"]),
                })
                .nullable()
                .optional()
                .describe(
                  "The strongest sanction on the signed-in member short of a suspension: `posting_restriction` refuses new content, replies and edits of their own, `content_approval` sends them to review",
                ),
              mfaEnrollmentRequired: z
                .boolean()
                .optional()
                .describe(
                  "The member's role requires two-factor sign-in and they have not set it up; their writes answer `403 MFA_ENROLLMENT_REQUIRED`",
                ),
              legal: zodMemberLegalStatus
                .nullable()
                .optional()
                .describe(
                  "The member's Terms of Service standing and the Privacy Policy notice to show; `null` for guests",
                ),
            }),
          },
        },
        description: "User",
      },
    },
  },
  handler: async c => {
    const user = c.get("user");
    // Match the no-model fast path in contentTranslationModelReady. When
    // models exist only the settings route knows if translation is enabled.
    const translationModelConfigured = Boolean(
      c.get("core")?.ai?.models.length,
    );
    if (!user) {
      const suspension = c.get("suspension");

      return c.json({
        translationModelConfigured,
        user: null,
        suspension: suspension ? { endsAt: suspension.endsAt } : null,
      });
    }

    const [
      { isAdmin, isModerator },
      notifications,
      mentions,
      uploadKinds,
      legal,
      mfaEnrollmentRequired,
      sanctions,
    ] = await Promise.all([
      getStaffFlags(c, user),
      getNotificationState(c.get("db"), user.id),
      resolveMentionPolicy(c),
      resolveEditorUploadKinds(c),
      loadMemberLegalStatus(c, user),
      needsMfaEnrollment(c, { admin: false, user }),
      findSanctions(c, user.id),
    ]);
    const restriction = sanctions
      .flatMap(({ endsAt, type }) =>
        type === "suspension" ? [] : [{ endsAt, type }],
      )
      .at(0);
    // Personalized state: never stored by a shared cache.
    c.header("Cache-Control", "private, no-store");

    return c.json({
      legal,
      mfaEnrollmentRequired,
      restriction: restriction ?? null,
      translationModelConfigured,
      user: {
        ...user,
        canMention: mentions.canMention,
        editorUploadKinds: [...uploadKinds],
        isAdmin,
        isModerator,
        notifications,
      },
    });
  },
});
