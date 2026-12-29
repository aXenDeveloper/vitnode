import { z } from "@hono/zod-openapi";
import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { buildNotificationType } from "@vitnode/api/lib/notifications/registry";
import { defineRoleSettings } from "@vitnode/api/lib/role-settings";
import { and, count, eq, gt, gte, inArray, lt } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  calendar_events as events,
  calendar_rsvps as guests,
} from "./database/events";
import { manifest } from "./manifest.gen";
import { weekly } from "./time";

const { buildModule, buildRoute } = bindApiPlugin(manifest);

export const roleSettings = defineRoleSettings(manifest, {
  events: {
    create: { type: "boolean", default: false, guests: false },
    manage: { type: "boolean", default: false, guests: false },
    attend: { type: "boolean", default: true, guests: false },
  },
});

export const changeNotification = buildNotificationType({
  id: "calendar.event_change",
  version: 1,
  schema: z.object({ cancelled: z.boolean(), title: z.string() }),
  category: "social",
  label: "@vitnode/calendar.notifications.label",
  icon: "calendar",
  defaults: { inApp: true, email: "none" },
  present: ({ data, t }) => ({
    title: t(
      data.cancelled
        ? "@vitnode/calendar.notifications.cancelled"
        : "@vitnode/calendar.notifications.changed",
      { title: data.title },
    ),
    target: "/calendar",
  }),
});

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

const field = z.string().trim();
const id = z.number().int().positive().max(2147483647);
const fields = z.object({
  title: field.min(1).max(140),
  detail: field.max(3000),
  place: field.max(180),
  zone: field.min(1).max(80),
  minutes: z.number().int().min(1).max(1440),
});

const output = z.object({
  create: z.boolean(),
  attend: z.boolean(),
  truncated: z.boolean(),
  items: z.array(
    fields.extend({
      id,
      revision: id,
      starts: z.string(),
      cancelled: z.boolean(),
      edit: z.boolean(),
      going: z.boolean(),
      total: z.number(),
    }),
  ),
});

const list = buildRoute({
  route: {
    method: "get",
    path: "/",
    description: "Public events for one UTC month with the viewer's RSVP",
    request: {
      query: z.object({ month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/) }),
    },
    responses: { 200: json(output, "Calendar entries") },
  },
  handler: async c => {
    const { month } = c.req.valid("query");
    const start = new Date(`${month}-01T00:00:00Z`);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    // Include adjacent dates so a viewer's time zone can cross a UTC boundary.
    const db = c.get("db");
    const user = c.get("user");
    const rows = await db
      .select()
      .from(events)
      .where(
        and(
          gte(events.starts, new Date(start.getTime() - 86400000)),
          lt(events.starts, new Date(end.getTime() + 86400000)),
        ),
      )
      .orderBy(events.starts, events.id)
      .limit(301);
    const page = rows.slice(0, 300);
    const ids = page.map(row => row.id);
    const totals = ids.length
      ? await db
          .select({ id: guests.eventId, total: count() })
          .from(guests)
          .where(inArray(guests.eventId, ids))
          .groupBy(guests.eventId)
      : [];
    const mine =
      ids.length && user
        ? await db
            .select({ id: guests.eventId })
            .from(guests)
            .where(
              and(eq(guests.userId, user.id), inArray(guests.eventId, ids)),
            )
        : [];
    const attending = new Set(mine.map(row => row.id));
    const sizes = new Map(totals.map(row => [row.id, row.total]));
    const rights = roleSettings.events;
    const manage = !!user && (await getRoleSetting(c, rights.manage));
    const create =
      manage || (!!user && (await getRoleSetting(c, rights.create)));
    const attend = !!user && (await getRoleSetting(c, rights.attend));

    return c.json(
      {
        attend,
        create,
        truncated: rows.length > page.length,
        items: page.map(({ authorId, starts, ...row }) => ({
          ...row,
          starts: starts.toISOString(),
          edit: manage || (create && authorId === user?.id),
          going: attending.has(row.id),
          total: sizes.get(row.id) ?? 0,
        })),
      },
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});

const input = fields.extend({
  start: z.string().regex(/^20\d\d-\d\d-\d\dT\d\d:\d\d$/),
  weeks: z.number().int().min(1).max(12),
  edit: z.object({ id, revision: id, cancelled: z.boolean() }).nullable(),
});

const responses = {
  200: json(z.object({ ok: z.boolean() }), "Saved"),
  400: { description: "Invalid input" },
  401: { description: "Sign in first" },
  403: { description: "Permission required" },
  409: { description: "The event changed or is no longer available" },
};

const save = buildRoute({
  route: {
    method: "post",
    path: "/save",
    description: "Create a weekly set or update one calendar occurrence",
    request: { body: { ...json(input, "Schedule"), required: true } },
    responses,
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const { start, weeks, edit, ...values } = c.req.valid("json");
    const manage = await getRoleSetting(c, roleSettings.events.manage);
    if (!manage && !(await getRoleSetting(c, roleSettings.events.create))) {
      throw new HTTPException(403);
    }
    let dates: Date[];
    try {
      dates = weekly(start, values.zone, weeks);
    } catch {
      throw new HTTPException(400);
    }
    const db = c.get("db");
    if (!edit) {
      await db.insert(events).values(
        dates.map(starts => ({
          ...values,
          authorId: user.id,
          starts,
        })),
      );
    } else {
      if (weeks !== 1) throw new HTTPException(400);
      await db.transaction(async tx => {
        const [updated] = await tx
          .update(events)
          .set({
            ...values,
            starts: dates[0],
            revision: edit.revision + 1,
            cancelled: edit.cancelled,
          })
          .where(
            and(
              eq(events.id, edit.id),
              eq(events.revision, edit.revision),
              manage ? undefined : eq(events.authorId, user.id),
            ),
          )
          .returning();
        if (!updated) throw new HTTPException(409);

        const attending = await tx
          .select({ id: guests.userId })
          .from(guests)
          .where(eq(guests.eventId, updated.id));
        const recipients = attending
          .map(row => row.id)
          .filter(value => value !== user.id);
        if (recipients.length) {
          await c.get("notifications").publish({
            type: changeNotification,
            tx,
            recipients,
            subject: { type: "calendar.event", id: updated.id },
            data: { title: updated.title, cancelled: updated.cancelled },
            idempotencyKey: `event:${updated.id}:${updated.revision}`,
          });
        }
      });
    }

    return c.json({ ok: true }, 200);
  },
});

const rsvp = buildRoute({
  route: {
    method: "post",
    path: "/rsvp",
    description: "Set your attendance at an upcoming event",
    request: {
      body: {
        ...json(
          z.object({ id, revision: id, going: z.boolean() }),
          "Attendance",
        ),
        required: true,
      },
    },
    responses,
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const body = c.req.valid("json");
    const db = c.get("db");
    const match = and(eq(guests.eventId, body.id), eq(guests.userId, user.id));
    if (!body.going) {
      await db.delete(guests).where(match);
    } else {
      if (!(await getRoleSetting(c, roleSettings.events.attend))) {
        throw new HTTPException(403);
      }
      await db.transaction(async tx => {
        const [row] = await tx
          .select()
          .from(events)
          .where(
            and(
              eq(events.id, body.id),
              eq(events.revision, body.revision),
              eq(events.cancelled, false),
              gt(events.starts, new Date()),
            ),
          )
          .for("update");
        if (!row) throw new HTTPException(409);
        await tx
          .insert(guests)
          .values({ eventId: row.id, userId: user.id })
          .onConflictDoNothing();
      });
    }

    return c.json({ ok: true }, 200);
  },
});

export const calendarModule = buildModule({
  name: "events",
  routes: [list, save, rsvp],
});
