import { and, asc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { camelCase, index, primaryKey } from "drizzle-orm/pg-core";
import { z } from "zod";

import type { EnvVariablesVitNode } from "@/middlewares/global.middleware";

import { core_users } from "@/database/users";

type Database = EnvVariablesVitNode["db"];

const id = z.number().int().positive().max(2147483647);
const actor = z.strictObject({ id, manage: z.boolean() });
const clean = (value: string) => !value.includes("\0");
const text = (limit: number) =>
  z.string().trim().min(1).max(limit).refine(clean);
const title = text(200);
const body = text(4000);
const prefixSchema = z.string().regex(/^[a-z][a-z0-9_]{0,23}$/);
const pageSize = 20;

/** Use a verified session and the result of a server-side permission check. */
export type WorkflowActor = z.infer<typeof actor>;

const bookingAction = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("add"),
    slot: z.iso.datetime({ offset: true }),
  }),
  z.strictObject({ op: z.literal("book"), id }),
  z.strictObject({ op: z.literal("cancel"), id }),
]);

/**
 * Single-capacity slots. Export the slots table from the plugin's database folder.
 * @example const visits = createBookings("clinic");
 */
export const createBookings = (prefix: string) => {
  const name = prefixSchema.parse(prefix);
  const slots = camelCase.table.withRLS(`${name}_slots`, t => ({
    id: t.serial().primaryKey(),
    slot: t.timestamp({ withTimezone: true }).notNull().unique(),
    owner: t
      .integer()
      .references(() => core_users.id, { onDelete: "set null" }),
  }));

  const forUser = (db: Database, user: WorkflowActor) => {
    const { id: member, manage } = actor.parse(user);

    const list = async (after?: number) => {
      const cursor = after === undefined ? undefined : id.parse(after);
      const rows = await db
        .select()
        .from(slots)
        .where(
          and(
            gt(slots.slot, new Date()),
            cursor ? gt(slots.id, cursor) : undefined,
          ),
        )
        .orderBy(asc(slots.id))
        .limit(pageSize);

      return rows.map(({ id, slot, owner }) => ({
        id,
        slot: slot.toISOString(),
        booked: owner !== null,
        mine: owner === member,
      }));
    };

    const apply = async (value: unknown) => {
      const result = bookingAction.safeParse(value);
      if (!result.success) return false;
      const action = result.data;
      if (action.op === "add") {
        const slot = new Date(action.slot);
        if (!manage || !(slot.getTime() > Date.now())) return false;
        const created = await db
          .insert(slots)
          .values({ slot })
          .onConflictDoNothing({ target: slots.slot })
          .returning({ id: slots.id });

        return created.length > 0;
      }

      // PostgreSQL rechecks the owner predicate after a competing update commits.
      const claim = action.op === "book";
      const changed = await db
        .update(slots)
        .set({ owner: claim ? member : null })
        .where(
          and(
            eq(slots.id, action.id),
            gt(slots.slot, new Date()),
            claim ? isNull(slots.owner) : eq(slots.owner, member),
          ),
        )
        .returning({ id: slots.id });

      return changed.length > 0;
    };

    return { apply, list };
  };

  return { action: bookingAction, forUser, slots };
};

const courseAction = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), title, body }),
  z.strictObject({ op: z.literal("enroll"), id }),
  z.strictObject({ op: z.literal("complete"), id }),
]);

/**
 * A course has one protected lesson and one completion flag per learner.
 * @example const library = createCourses("school");
 */
export const createCourses = (prefix: string) => {
  const name = prefixSchema.parse(prefix);
  const courses = camelCase.table.withRLS(`${name}_courses`, t => ({
    id: t.serial().primaryKey(),
    title: t.text().notNull(),
    body: t.text().notNull(),
  }));
  const enrollments = camelCase.table.withRLS(
    `${name}_enrollments`,
    t => ({
      course: t
        .integer()
        .notNull()
        .references(() => courses.id, { onDelete: "cascade" }),
      learner: t
        .integer()
        .notNull()
        .references(() => core_users.id, { onDelete: "cascade" }),
      completed: t.boolean().notNull().default(false),
    }),
    t => [primaryKey({ columns: [t.course, t.learner] })],
  );

  const forUser = (db: Database, user: WorkflowActor) => {
    const { id: member, manage } = actor.parse(user);
    const list = async (after?: number) => {
      const cursor = after === undefined ? undefined : id.parse(after);
      const rows = await db
        .select({
          id: courses.id,
          title: courses.title,
          body: courses.body,
          completed: enrollments.completed,
        })
        .from(courses)
        .leftJoin(
          enrollments,
          and(
            eq(enrollments.course, courses.id),
            eq(enrollments.learner, member),
          ),
        )
        .where(cursor ? gt(courses.id, cursor) : undefined)
        .orderBy(asc(courses.id))
        .limit(pageSize);

      return rows.map(({ id, title, body, completed }) => ({
        id,
        title,
        enrolled: completed !== null,
        completed: completed ?? false,
        ...(manage || completed !== null ? { body } : {}),
      }));
    };

    const apply = async (value: unknown) => {
      const result = courseAction.safeParse(value);
      if (!result.success) return false;
      const action = result.data;
      if (action.op === "add") {
        if (!manage) return false;
        await db
          .insert(courses)
          .values({ title: action.title, body: action.body });

        return true;
      }
      if (action.op === "complete") {
        const changed = await db
          .update(enrollments)
          .set({ completed: true })
          .where(
            and(
              eq(enrollments.course, action.id),
              eq(enrollments.learner, member),
            ),
          )
          .returning({ course: enrollments.course });

        return changed.length > 0;
      }

      return db.transaction(async tx => {
        const [found] = await tx
          .select({ id: courses.id })
          .from(courses)
          .where(eq(courses.id, action.id))
          .for("key share");
        if (!found) return false;
        await tx
          .insert(enrollments)
          .values({ course: action.id, learner: member })
          .onConflictDoNothing();

        return true;
      });
    };

    return { apply, list };
  };

  return { action: courseAction, courses, enrollments, forUser };
};

/** A visible reply identifies which side answered without exposing account IDs. */
export interface SupportReply {
  staff: boolean;
  body: string;
}

const supportAction = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), title }),
  z.strictObject({ op: z.literal("reply"), id, body }),
  z.strictObject({ op: z.literal("close"), id }),
]);

/**
 * Private tickets for a requester and staff. Lists include up to 50 replies per ticket.
 * @example const desk = createSupport("helpdesk");
 */
export const createSupport = (prefix: string) => {
  const name = prefixSchema.parse(prefix);
  const tickets = camelCase.table.withRLS(
    `${name}_tickets`,
    t => ({
      id: t.serial().primaryKey(),
      owner: t
        .integer()
        .notNull()
        .references(() => core_users.id, { onDelete: "cascade" }),
      title: t.text().notNull(),
      closed: t.boolean().notNull().default(false),
      replyCount: t.integer().notNull().default(0),
    }),
    t => [index().on(t.owner, t.id)],
  );
  const replies = camelCase.table.withRLS(
    `${name}_replies`,
    t => ({
      id: t.serial().primaryKey(),
      ticket: t
        .integer()
        .notNull()
        .references(() => tickets.id, { onDelete: "cascade" }),
      author: t
        .integer()
        .references(() => core_users.id, { onDelete: "set null" }),
      staff: t.boolean().notNull(),
      body: t.text().notNull(),
    }),
    t => [index().on(t.ticket, t.id)],
  );

  const forUser = (db: Database, user: WorkflowActor) => {
    const { id: member, manage } = actor.parse(user);
    const access = manage ? undefined : eq(tickets.owner, member);

    const list = async (after?: number) => {
      const cursor = after === undefined ? undefined : id.parse(after);
      const rows = await db
        .select({
          id: tickets.id,
          title: tickets.title,
          closed: tickets.closed,
        })
        .from(tickets)
        .where(and(access, cursor ? gt(tickets.id, cursor) : undefined))
        .orderBy(asc(tickets.id))
        .limit(pageSize);
      if (!rows.length) return [];

      const messages = await db
        .select({
          ticket: replies.ticket,
          staff: replies.staff,
          body: replies.body,
        })
        .from(replies)
        .where(
          inArray(
            replies.ticket,
            rows.map(row => row.id),
          ),
        )
        .orderBy(asc(replies.id));
      const threads = new Map<number, SupportReply[]>();
      for (const { ticket, staff, body } of messages) {
        const thread = threads.get(ticket) ?? [];
        thread.push({ staff, body });
        threads.set(ticket, thread);
      }

      return rows.map(row => ({
        ...row,
        replies: threads.get(row.id) ?? [],
      }));
    };

    const apply = async (value: unknown) => {
      const result = supportAction.safeParse(value);
      if (!result.success) return false;
      const action = result.data;
      if (action.op === "add") {
        const ticket = { title: action.title, owner: member };
        await db.insert(tickets).values(ticket);

        return true;
      }
      const open = and(
        access,
        eq(tickets.id, action.id),
        eq(tickets.closed, false),
      );
      if (action.op === "close") {
        if (!manage) return false;
        const changed = await db
          .update(tickets)
          .set({ closed: true })
          .where(open)
          .returning({ id: tickets.id });

        return changed.length > 0;
      }

      return db.transaction(async tx => {
        // Taking the parent row lock also serializes replies with close.
        const [ticket] = await tx
          .update(tickets)
          .set({ replyCount: sql`${tickets.replyCount} + 1` })
          .where(and(open, lt(tickets.replyCount, 50)))
          .returning({ id: tickets.id });
        if (!ticket) return false;
        const message = {
          ticket: ticket.id,
          author: member,
          staff: manage,
          body: action.body,
        };
        await tx.insert(replies).values(message);

        return true;
      });
    };

    return { apply, list };
  };

  return { action: supportAction, forUser, replies, tickets };
};

const listingAction = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), price: id, title }),
  z.strictObject({ op: z.literal("approve"), id }),
  z.strictObject({ op: z.literal("remove"), id }),
]);

/** Private submissions, staff approval and owner removal for a headless board. */
export const createClassifieds = (prefix: string) => {
  const name = prefixSchema.parse(prefix);
  const listings = camelCase.table.withRLS(
    `${name}_classifieds`,
    t => ({
      id: t.serial().primaryKey(),
      owner: t
        .integer()
        .notNull()
        .references(() => core_users.id, { onDelete: "cascade" }),
      title: t.text().notNull(),
      price: t.integer().notNull(),
      approved: t.boolean().notNull().default(false),
    }),
    t => [index().on(t.owner, t.id)],
  );

  const forUser = (db: Database, user: WorkflowActor) => {
    const { id: member, manage } = actor.parse(user);
    const mine = eq(listings.owner, member);
    const access = manage ? undefined : or(mine, eq(listings.approved, true));

    const list = async (after?: number) => {
      const cursor = after === undefined ? undefined : id.parse(after);
      const rows = await db
        .select()
        .from(listings)
        .where(and(access, cursor ? gt(listings.id, cursor) : undefined))
        .orderBy(asc(listings.id))
        .limit(pageSize);

      return rows.map(({ owner, ...row }) => ({
        ...row,
        mine: owner === member,
      }));
    };

    const apply = async (value: unknown) => {
      const parsed = listingAction.safeParse(value);
      if (!parsed.success) return false;
      const action = parsed.data;
      if (action.op === "add") {
        const row = { owner: member, price: action.price, title: action.title };
        await db.insert(listings).values(row);

        return true;
      }

      const target = eq(listings.id, action.id);
      if (action.op === "approve") {
        if (!manage) return false;
        const changed = await db
          .update(listings)
          .set({ approved: true })
          .where(and(target, eq(listings.approved, false)))
          .returning({ id: listings.id });

        return changed.length > 0;
      }

      const removed = await db
        .delete(listings)
        .where(and(target, mine))
        .returning({ id: listings.id });

      return removed.length > 0;
    };

    return { apply, list };
  };

  return { action: listingAction, forUser, listings };
};

const feedAction = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("add"), body }),
  z.strictObject({ op: z.literal("comment"), id, body }),
  z.strictObject({ op: z.literal("like"), id }),
  z.strictObject({ op: z.literal("hide"), id }),
]);

/** A small member feed with one vote per account and up to 50 comments per post. */
export const createFeed = (prefix: string) => {
  const name = prefixSchema.parse(prefix);
  const posts = camelCase.table.withRLS(`${name}_feed`, t => ({
    id: t.serial().primaryKey(),
    author: t
      .integer()
      .notNull()
      .references(() => core_users.id, { onDelete: "cascade" }),
    body: t.text().notNull(),
    hidden: t.boolean().notNull().default(false),
    likes: t.integer().notNull().default(0),
    comments: t.integer().notNull().default(0),
  }));
  const votes = camelCase.table.withRLS(
    `${name}_feed_likes`,
    t => ({
      post: t
        .integer()
        .notNull()
        .references(() => posts.id, { onDelete: "cascade" }),
      member: t
        .integer()
        .notNull()
        .references(() => core_users.id, { onDelete: "cascade" }),
    }),
    t => [primaryKey({ columns: [t.post, t.member] })],
  );
  const comments = camelCase.table.withRLS(
    `${name}_feed_comments`,
    t => ({
      id: t.serial().primaryKey(),
      post: t
        .integer()
        .notNull()
        .references(() => posts.id, { onDelete: "cascade" }),
      author: t
        .integer()
        .references(() => core_users.id, { onDelete: "set null" }),
      body: t.text().notNull(),
    }),
    t => [index().on(t.post, t.id)],
  );

  const forUser = (db: Database, user: WorkflowActor) => {
    const { id: member, manage } = actor.parse(user);
    const visible = eq(posts.hidden, false);
    const list = async (after?: number) => {
      const cursor = after === undefined ? undefined : id.parse(after);
      const rows = await db
        .select({ id: posts.id, body: posts.body, likes: posts.likes })
        .from(posts)
        .where(and(visible, cursor ? gt(posts.id, cursor) : undefined))
        .orderBy(asc(posts.id))
        .limit(pageSize);
      if (!rows.length) return [];

      const ids = rows.map(row => row.id);
      const [mine, messages] = await Promise.all([
        db
          .select({ post: votes.post })
          .from(votes)
          .where(and(eq(votes.member, member), inArray(votes.post, ids))),
        db
          .select({ post: comments.post, body: comments.body })
          .from(comments)
          .where(inArray(comments.post, ids))
          .orderBy(asc(comments.id)),
      ]);
      const liked = new Set(mine.map(row => row.post));
      const threads = new Map<number, string[]>();
      for (const message of messages) {
        const thread = threads.get(message.post) ?? [];
        thread.push(message.body);
        threads.set(message.post, thread);
      }

      return rows.map(row => ({
        ...row,
        comments: threads.get(row.id) ?? [],
        liked: liked.has(row.id),
      }));
    };

    const apply = async (value: unknown) => {
      const parsed = feedAction.safeParse(value);
      if (!parsed.success) return false;
      const action = parsed.data;
      if (action.op === "add") {
        await db.insert(posts).values({ author: member, body: action.body });

        return true;
      }
      const target = and(eq(posts.id, action.id), visible);
      if (action.op === "hide") {
        if (!manage) return false;
        const changed = await db
          .update(posts)
          .set({ hidden: true })
          .where(target)
          .returning({ id: posts.id });

        return changed.length > 0;
      }

      return db.transaction(async tx => {
        if (action.op === "comment") {
          const [open] = await tx
            .update(posts)
            .set({ comments: sql`${posts.comments} + 1` })
            .where(and(target, lt(posts.comments, 50)))
            .returning({ id: posts.id });
          if (!open) return false;
          const row = { post: open.id, author: member, body: action.body };
          await tx.insert(comments).values(row);

          return true;
        }

        const [post] = await tx
          .select({ id: posts.id })
          .from(posts)
          .where(target)
          .for("update");
        if (!post) return false;
        const added = await tx
          .insert(votes)
          .values({ post: post.id, member })
          .onConflictDoNothing()
          .returning({ post: votes.post });
        if (added.length) {
          await tx
            .update(posts)
            .set({ likes: sql`${posts.likes} + 1` })
            .where(target);
        }

        return true;
      });
    };

    return { apply, list };
  };

  return { action: feedAction, comments, forUser, posts, votes };
};
