import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "@/content/access/server/http";
import {
  ANNOUNCEMENT_TONES,
  ANNOUNCEMENTS_PAGE_CACHE_TAG,
} from "@/lib/announcements/const";
import { deliverAnnouncements } from "@/lib/announcements/delivery";
import { setPageCacheTags } from "@/lib/page-cache";
import { json } from "@/modules/moderation/moderation.schema";

export const publicAnnouncementSchema = z.object({
  id: z.number(),
  title: z.string(),
  body: z.string(),
  tone: z.enum(ANNOUNCEMENT_TONES),
  dismissible: z.boolean(),
  contentRevision: z.number(),
  endsAt: z.string().nullable(),
  cta: z.object({ href: z.string(), label: z.string() }).nullable(),
});

export const activeAnnouncementsRoute = buildRoute({
  route: {
    method: "get",
    path: "/active",
    description:
      "The notices this viewer gets on a page, best first. Pass `family` and `resourceId` for a forum or another registered placement; the server checks the resource exists and is visible to the viewer, and otherwise answers with site-wide notices only. A guest's answer is the same for every guest and may be kept by a shared render; a member's is private",
    request: {
      query: z.object({
        family: z.string().min(1).max(64).optional(),
        resourceId: z
          .string()
          .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/)
          .optional(),
        locale: z.string().min(1).max(32).optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(publicAnnouncementSchema),
          nextTransitionAt: z.string().nullable(),
          serverNow: z.string(),
        }),
        "Notices for this page",
      ),
    },
  },
  handler: async c => {
    const { family, locale, resourceId } = c.req.valid("query");
    const { i18n } = c.get("core");
    const known = i18n.locales.some(item => item.code === locale);
    const now = new Date();
    const delivery = await deliverAnnouncements(c, {
      context:
        family && resourceId
          ? { family, resourceId }
          : { family: null, resourceId: null },
      locale: locale && known ? locale : i18n.defaultLocale,
      now,
    });

    if (delivery.shareable) {
      setPageCacheTags(c, [ANNOUNCEMENTS_PAGE_CACHE_TAG]);
    }

    return c.json(
      {
        items: delivery.items,
        nextTransitionAt: delivery.nextTransitionAt,
        serverNow: now.toISOString(),
      },
      200,
      delivery.shareable ? {} : CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});
