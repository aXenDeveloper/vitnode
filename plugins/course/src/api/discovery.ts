import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { core_users } from "@vitnode/api/database/users";
import { checkStaffPermission } from "@vitnode/api/lib/check-staff-permission";
import { and, eq, desc, asc, sql, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { CourseDraft, LearnerAction } from "@/contracts";

import {
  course_categories as categories,
  course_courses as courses,
  course_releases as releases,
  course_reviews as reviews,
  course_instructors as instructors,
} from "@/database/courses";
import {
  discoveryAction,
  type Category,
  type DiscoveryAction,
  type Moderation,
  type Opinions,
} from "@/discovery";
import { staffPermissions } from "@/staff-permissions";

import type { Viewer } from "./access";

import { buildRoute } from "./builders";

export function visibleCategories(rows: Category[], viewer: Viewer) {
  const roles = new Set(viewer?.roles);
  const allowed = new Set(
    rows
      .filter(r => !r.roleIds.length || r.roleIds.some(id => roles.has(id)))
      .map(r => r.id),
  );
  return rows
    .filter(r => allowed.has(r.id) && (!r.parentId || allowed.has(r.parentId)))
    .map(({ id, name, description, parentId }) => ({
      id,
      name,
      description,
      parentId,
    }));
}
export const readCategories = async (db: ContentDatabase) =>
  await db.select().from(categories).orderBy(asc(categories.name));
export async function assertCategory(
  db: ContentDatabase,
  id: number | undefined,
  viewer: Viewer | "staff",
) {
  if (!id) return;
  const [row] = await db
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .for("share");
  if (!row) throw new HTTPException(404);
  if (viewer === "staff") return;
  const parent = row.parentId
    ? await db
        .select()
        .from(categories)
        .where(eq(categories.id, row.parentId))
        .for("share")
    : [];
  if (!visibleCategories([row, ...parent], viewer).some(cat => cat.id === id))
    throw new HTTPException(404);
}
const reviewFields = {
  name: core_users.name,
  rating: reviews.rating,
  body: reviews.body,
  published: reviews.published,
  updatedAt: reviews.updatedAt,
};

export async function opinions(
  db: ContentDatabase,
  courseId: number,
  viewer: Viewer,
  enrolled: boolean,
  mode: CourseDraft["reviewsMode"],
  action: LearnerAction,
): Promise<Opinions> {
  const userId = viewer?.id;
  const page = action.type === "opinions" ? action.page : 1;
  const own = and(
    eq(reviews.courseId, courseId),
    eq(reviews.userId, userId ?? 0),
  );
  const published = and(
    eq(reviews.courseId, courseId),
    eq(reviews.published, true),
  );
  let canRate = false;
  if (userId && enrolled) {
    const [self] = await db
      .select({ author: courses.authorId, instructor: instructors.userId })
      .from(courses)
      .leftJoin(
        instructors,
        and(
          eq(instructors.courseId, courses.id),
          eq(instructors.userId, userId),
        ),
      )
      .where(eq(courses.id, courseId));
    canRate = self.author !== userId && !self.instructor;
  }
  if (action.type === "rate") {
    if (!userId || !enrolled || (!canRate && action.review))
      throw new HTTPException(403);
    if (!action.review) await db.delete(reviews).where(own);
    else {
      const next = {
        ...action.review,
        published: mode !== "moderated",
        updatedAt: new Date(),
      };
      await db
        .insert(reviews)
        .values({ courseId, userId, ...next })
        .onConflictDoUpdate({
          target: [reviews.courseId, reviews.userId],
          set: next,
        });
    }
  }
  const list = await db
    .select(reviewFields)
    .from(reviews)
    .innerJoin(core_users, eq(core_users.id, reviews.userId))
    .where(published)
    .orderBy(desc(reviews.updatedAt), asc(reviews.userId))
    .offset((page - 1) * 10)
    .limit(11);
  const [mine] =
    userId && enrolled
      ? await db
          .select(reviewFields)
          .from(reviews)
          .innerJoin(core_users, eq(core_users.id, reviews.userId))
          .where(own)
      : [];
  const stats = await db
    .select({ rating: reviews.rating, n: sql<number>`count(*)::int` })
    .from(reviews)
    .where(published)
    .groupBy(reviews.rating);
  const distribution = [0, 0, 0, 0, 0];
  let sum = 0,
    total = 0;
  for (const { rating, n } of stats) {
    distribution[rating - 1] = n;
    sum += rating * n;
    total += n;
  }
  const format = (row: (typeof list)[number]) => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  });
  return {
    canRate,
    page,
    total,
    distribution,
    average: total ? sum / total : 0,
    mine: mine && format(mine),
    entries: list.slice(0, 10).map(format),
    more: list.length > 10,
  };
}

async function manageDiscovery(
  c: Context,
  action: DiscoveryAction,
): Promise<Moderation> {
  const actor = c.get("admin")?.user.id;
  if (!actor) throw new HTTPException(403);
  const db = c.get("db");
  const all = await checkStaffPermission(c, {
    type: "admin",
    ...staffPermissions.admin.courses.all,
  });
  if (action.type === "categories")
    return { categories: await readCategories(db) };
  if (action.type === "category" || action.type === "remove") {
    if (!all) throw new HTTPException(403);
    await db.transaction(async tx => {
      // Serialise rare tree edits so two concurrent moves cannot create a cycle.
      await tx.execute(
        sql`lock table ${categories} in share row exclusive mode`,
      );
      const rows = await readCategories(tx);
      const id = action.id;
      if (id && !rows.some(r => r.id === id)) throw new HTTPException(404);
      const children = id && rows.some(r => r.parentId === id);
      if (action.type === "remove") {
        const used = await tx
          .select({ id: courses.id })
          .from(courses)
          .leftJoin(releases, eq(releases.courseId, courses.id))
          .where(
            or(
              sql`${courses.draft}->>'categoryId'=${String(action.id)}`,
              sql`${releases.content}->>'categoryId'=${String(action.id)}`,
            ),
          )
          .limit(1);
        if (children || used.length) throw new HTTPException(409);
        await tx.delete(categories).where(eq(categories.id, action.id));
        return;
      }
      const next = action.category;
      if (
        next.parentId &&
        (next.parentId === id ||
          children ||
          !rows.some(r => r.id === next.parentId && !r.parentId))
      )
        throw new HTTPException(409);
      if (
        rows.some(
          r =>
            r.id !== id &&
            r.parentId === next.parentId &&
            r.name.toLowerCase() === next.name.toLowerCase(),
        )
      )
        throw new HTTPException(409);
      if (id)
        await tx.update(categories).set(next).where(eq(categories.id, id));
      else await tx.insert(categories).values(next);
    });
    return { categories: await readCategories(db) };
  }
  const [scope] = await db
    .select({ id: courses.id })
    .from(courses)
    .where(
      and(
        eq(courses.id, action.courseId),
        all ? undefined : eq(courses.authorId, actor),
      ),
    );
  if (!scope) throw new HTTPException(404);
  if (action.type === "moderate") {
    const where = and(
      eq(reviews.courseId, action.courseId),
      eq(reviews.userId, action.userId),
      eq(reviews.updatedAt, new Date(action.updatedAt)),
    );
    const changed =
      action.decision === "remove"
        ? await db.delete(reviews).where(where).returning()
        : await db
            .update(reviews)
            .set({ published: true })
            .where(where)
            .returning();
    if (!changed.length) throw new HTTPException(409);
    return {};
  }
  const items = await db
    .select({ ...reviewFields, userId: reviews.userId })
    .from(reviews)
    .innerJoin(core_users, eq(core_users.id, reviews.userId))
    .where(eq(reviews.courseId, action.courseId))
    .orderBy(
      asc(reviews.published),
      desc(reviews.updatedAt),
      asc(reviews.userId),
    )
    .offset((action.page - 1) * 20)
    .limit(21);
  return {
    queue: items
      .slice(0, 20)
      .map(row => ({ ...row, updatedAt: row.updatedAt.toISOString() })),
    more: items.length > 20,
  };
}

export const discoveryRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.courses.manage,
  route: {
    method: "post",
    path: "/discovery",
    description: "Manage catalog categories and moderate course reviews.",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: discoveryAction } },
      },
    },
    responses: {
      200: {
        description: "Catalog settings",
        content: {
          "application/json": {
            schema: z.custom<Moderation>().openapi({ type: "object" }),
          },
        },
      },
      403: { description: "Permission required" },
      404: { description: "Missing course or category" },
      409: { description: "Category in use or review changed" },
    },
  },
  handler: async c =>
    c.json(await manageDiscovery(c, c.req.valid("json")), 200, {
      "Cache-Control": "private, no-store",
    }),
});
