import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Context } from "hono";

import {
  core_users,
  core_users_secondary_roles,
} from "@vitnode/api/database/users";
import { defineEvent } from "@vitnode/api/lib/event-definition";
import { between, desc, eq, inArray, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { State, RequestData, View } from "../model";

import { active, local, add, monthOf, monthOffset, cutoff } from "../calendar";
import {
  hr_config,
  hr_people,
  hr_leaves,
  hr_months,
  hr_audit,
} from "../database/hr";
import { initial, emptyMonth } from "../defaults";
import { manifest } from "../manifest.gen";
import { check, allowed } from "./leave";
import { hrNotice } from "./notifications";
import { project } from "./view";
import { apply, identity, type Notice } from "./workflow";
export const changed = defineEvent({
  pluginId: manifest.id,
  name: "hr.changed",
  payload: z.object({ action: z.string(), revision: z.number() }),
});
type Input = Omit<RequestData, "action" | "revision"> &
  Partial<Pick<RequestData, "revision" | "action">>;
const failures = new Set([
  "denied",
  "gap",
  "clock",
  "duplicate",
  "closed",
  "account",
  "overlap",
  "missing",
  "dates",
  "balance",
  "hours",
  "unit",
  "reason",
  "rest",
  "deadline",
  "full",
  "stale",
]);
export const operate = async (
  c: Context<EnvVitNode>,
  input: Input,
  access: "admin" | "member" | "cron",
): Promise<View | null> => {
  const admin = access === "admin",
    cron = access === "cron";
  const user = admin ? c.get("admin")?.user.id : c.get("user")?.id;
  if (!cron && !user) throw new HTTPException(401);
  const db = c.get("db");
  let event: { action: string; revision: number } | undefined;
  try {
    const view = await db.transaction(async tx => {
      // A single installation revision serialises cross-ward edits, approvals and parking claims.
      const write = !!input.action || cron;
      if (write)
        await tx.execute(sql`select pg_advisory_xact_lock(19790427, 122)`);
      const [config] = await tx
        .select()
        .from(hr_config)
        .where(eq(hr_config.id, 1));
      const s: State = {
        ...initial(),
        ...config?.data,
        revision: config?.revision ?? 0,
      };
      if (input.action) check(input.revision === s.revision, "stale");
      const now = local(s.settings.zone),
        today = now.slice(0, 10);
      const month = cron ? monthOf(today) : input.month,
        year = +month.slice(0, 4);
      const profiles = await tx.select().from(hr_people);
      s.people = profiles.map(x => ({ ...x.profile, user: x.userId }));
      if (!admin && !cron) check(s.people.some(p => p.user === user));
      const accounts = s.people.flatMap(p => (p.user ? [p.user] : []));
      if (input.action?.type === "people")
        accounts.push(
          ...input.action.values.flatMap(p => (p.user ? [p.user] : [])),
        );
      if (user) accounts.push(user);
      const roles = new Map<number, number[]>();
      if (accounts.length) {
        for (const u of await tx
          .select({ id: core_users.id, role: core_users.roleId })
          .from(core_users)
          .where(inArray(core_users.id, accounts)))
          roles.set(u.id, [u.role]);
        for (const u of await tx
          .select()
          .from(core_users_secondary_roles)
          .where(inArray(core_users_secondary_roles.userId, accounts)))
          roles.get(u.userId)?.push(u.roleId);
      }
      const actor = identity(s, user ?? 0, admin || cron, today, roles);
      const rows = await tx
        .select()
        .from(hr_months)
        .where(
          between(
            hr_months.month,
            monthOffset(month, -1),
            monthOffset(month, 4),
          ),
        );
      s.months = Object.fromEntries(rows.map(row => [row.month, row.data]));
      s.leaves = (
        await tx
          .select()
          .from(hr_leaves)
          .where(between(hr_leaves.year, year - 1, year + 1))
      ).map(x => x.data);
      const previous = new Map(
        rows.map(r => [r.month, JSON.stringify(r.data)]),
      );
      const oldLeaves = new Map(s.leaves.map(l => [l.id, JSON.stringify(l)]));
      const notices: Notice[] = [];
      let persist = write;
      const cmd = input.action;
      if (cmd) {
        const result = apply(
          s,
          actor,
          { ...input, revision: s.revision, action: cmd },
          now,
          roles,
        );
        persist = !result.preview;
        notices.push(...result.notices);
      } else if (cron) {
        if (!config) return null;
        const next = monthOffset(month, 1),
          end = cutoff(next, s.settings);
        if (s.settings.options.length) {
          const m = (s.months[next] ??= emptyMonth());
          const eligible = s.people.filter(
            p =>
              active(p.start, p.end, next + "-01") &&
              allowed(
                s.settings.benefitRoles,
                p.user ? (roles.get(p.user) ?? []) : p.profile,
              ),
          );
          if (now >= end && !m.sealed) {
            if (s.settings.renew)
              for (const entry of s.months[month]?.benefits ?? [])
                if (
                  entry.value &&
                  s.settings.options.includes(entry.value) &&
                  eligible.some(p => p.id === entry.person) &&
                  !m.benefits.some(v => v.person === entry.person) &&
                  (!s.settings.limit ||
                    m.benefits.filter(v => v.value).length < s.settings.limit)
                )
                  m.benefits.push(entry);
            m.sealed = true;
          } else if (add(today, 2) === end.slice(0, 10))
            notices.push({
              event: "benefit",
              people: eligible
                .filter(p => !m.benefits.some(x => x.person === p.id))
                .map(p => p.id),
            });
        }
        const pending = s.leaves.filter(
          l =>
            ["second", "pending", "cancel"].includes(l.status) &&
            l.due <= today,
        );
        if (pending.length)
          notices.push({
            event: "review",
            people: s.people
              .filter(p =>
                pending.some(
                  l =>
                    p.lead.includes(l.ward) ||
                    s.wards.some(
                      w =>
                        w.id === l.ward &&
                        w.deputy === p.id &&
                        w.from &&
                        w.until &&
                        active(w.from, w.until, today),
                    ),
                ),
              )
              .map(p => p.id),
          });
        persist = Object.entries(s.months).some(
          ([k, v]) => previous.get(k) !== JSON.stringify(v),
        );
      }
      if (persist) {
        s.revision++;
        const action = cmd
          ? cmd.type + ("operation" in cmd ? "." + cmd.operation : "")
          : "seal";
        const data = {
          settings: s.settings,
          policies: s.policies,
          wards: s.wards,
          adjustments: s.adjustments,
        };
        await tx
          .insert(hr_config)
          .values({ id: 1, revision: s.revision, data })
          .onConflictDoUpdate({
            target: hr_config.id,
            set: { revision: s.revision, data },
          });
        if (cmd?.type === "people")
          for (const { user: userId, ...profile } of cmd.values)
            await tx
              .insert(hr_people)
              .values({ id: profile.id, userId, profile })
              .onConflictDoUpdate({
                target: hr_people.id,
                set: { userId, profile },
              });
        for (const [k, v] of Object.entries(s.months))
          if (previous.get(k) !== JSON.stringify(v))
            await tx
              .insert(hr_months)
              .values({ month: k, data: v })
              .onConflictDoUpdate({
                target: hr_months.month,
                set: { data: v },
              });
        for (const l of s.leaves)
          if (oldLeaves.get(l.id) !== JSON.stringify(l))
            await tx
              .insert(hr_leaves)
              .values({ id: l.id, year: +l.start.slice(0, 4), data: l })
              .onConflictDoUpdate({ target: hr_leaves.id, set: { data: l } });
        await tx.insert(hr_audit).values({
          actor: user ?? 0,
          action,
          subject: month + " " + (input.ward ?? ""),
          snapshot: {
            command: cmd,
            live:
              action === "period.publish" ? s.months[month]?.live : undefined,
          },
        });
        event = { action, revision: s.revision };
      }
      if (persist || cron)
        for (const notice of notices) {
          const recipients = s.people.flatMap(p =>
            notice.people.includes(p.id) && p.user ? [p.user] : [],
          );
          if (recipients.length)
            await c.get("notifications").publish({
              type: hrNotice,
              tx,
              recipients,
              subject: {
                type: "hr.update",
                id: cron ? today : String(s.revision),
              },
              data: { event: notice.event, zone: s.settings.zone },
              idempotencyKey:
                "hr:" + (cron ? today : s.revision) + ":" + notice.event,
            });
        }
      if (cron) return null;
      const history = admin
        ? (
            await tx
              .select({
                at: hr_audit.at,
                actor: hr_audit.actor,
                action: hr_audit.action,
                subject: hr_audit.subject,
              })
              .from(hr_audit)
              .orderBy(desc(hr_audit.id))
              .limit(50)
          ).map(row => ({ ...row, at: row.at.toISOString() }))
        : [];
      return project(s, actor, input, today, history);
    });
    if (event) await c.get("events").emit(changed, event);
    return view;
  } catch (e) {
    if (e instanceof Error && failures.has(e.message))
      throw new HTTPException(e.message === "denied" ? 403 : 409, {
        res: Response.json(
          { error: e.message },
          {
            status: e.message === "denied" ? 403 : 409,
            headers: { "Cache-Control": "no-store" },
          },
        ),
      });
    throw e;
  }
};
