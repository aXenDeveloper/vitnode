import type { ContentDatabase } from "@vitnode/api/content/server";

import { core_users } from "@vitnode/api/database/users";
import { and, desc, eq, isNull, or, sql, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { Card, CourseDraft } from "@/contracts";

import {
  course_courses as courses,
  course_reviews as reviews,
  course_enrollments as enrollments,
  course_releases as releases,
} from "@/database/courses";
import {
  filterCatalog,
  type Filters,
  type NavigationCategory,
} from "@/discovery";

export type Viewer = { id: number; roles: number[] } | null;
export type Enrollment = typeof enrollments.$inferSelect;

/** The latest policy controls even learners continuing an earlier edition. Explicit revocation wins. */
export const accessTo = (
  policy: Pick<CourseDraft, "roleIds" | "visibility" | "access">,
  viewer: Viewer,
  enrollment?: Pick<Enrollment, "assigned" | "revoked"> | null,
) => {
  const roles = policy.access === "role" ? new Set(policy.roleIds) : undefined;
  const allowed =
    !!viewer &&
    !enrollment?.revoked &&
    (enrollment?.assigned === true ||
      (roles !== undefined && viewer.roles.some(id => roles.has(id))) ||
      (policy.access === "self" && policy.visibility !== "private"));
  return {
    visible: policy.visibility !== "private" || allowed,
    enrolled: allowed && !!enrollment,
    canEnroll: allowed && !enrollment,
  };
};

export const cardOf = (
  draft: CourseDraft,
  id: number,
  version: number,
  access: ReturnType<typeof accessTo>,
  member?: Enrollment,
): Card => ({
  id,
  version,
  title: draft.title,
  cover: draft.cover,
  categoryId: draft.categoryId,
  description: draft.description,
  level: draft.level,
  locale: draft.locale,
  minutes: draft.minutes,
  access: draft.access,
  visibility: draft.visibility,
  canEnroll: access.canEnroll,
  enrolled: access.enrolled,
  progress: member?.percent ?? 0,
  resumeId: member?.progress.resumeId,
});

/** Project only display fields and the current policy. Never hydrate the bank or draft for a catalog. */
export const catalog = async (
  db: ContentDatabase,
  viewer: Viewer,
  categories: NavigationCategory[],
  filters: Filters,
) => {
  const categoryIds = new Set(categories.map(row => row.id));
  const counts = db
    .select({
      courseId: enrollments.courseId,
      n: sql<number>`count(*)::int`.as("learners"),
    })
    .from(enrollments)
    .where(eq(enrollments.revoked, false))
    .groupBy(enrollments.courseId)
    .as("counts");
  const ratings = db
    .select({
      courseId: reviews.courseId,
      n: sql<number>`count(*)::int`.as("ratings"),
      average: sql<number>`avg(${reviews.rating})::float8`.as("average"),
    })
    .from(reviews)
    .where(eq(reviews.published, true))
    .groupBy(reviews.courseId)
    .as("stars");
  const pinned = alias(releases, "pinned");
  const policy = releases.content;
  const display = sql`coalesce(${pinned.content},${policy})`;
  const rows = await db
    .select({
      id: courses.id,
      version: sql<number>`coalesce(${enrollments.version},${courses.publishedVersion})`,
      author: core_users.name,
      categoryId: sql<number | null>`(${policy}->>'categoryId')::int`,
      average: sql<number>`case when ${policy}->>'reviewsMode'='off' then 0 else coalesce(${ratings.average},0) end`,
      ratings: sql<number>`case when ${policy}->>'reviewsMode'='off' then 0 else coalesce(${ratings.n},0) end`,
      students: sql<number>`coalesce(${counts.n},0)`,
      title: sql<string>`${display}->>'title'`,
      description: sql<string>`${display}->>'description'`,
      level: sql<string>`${display}->>'level'`,
      locale: sql<string>`${display}->>'locale'`,
      minutes: sql<number>`(${display}->>'minutes')::int`,
      visibility: sql<Card["visibility"]>`${policy}->>'visibility'`,
      access: sql<Card["access"]>`${policy}->>'access'`,
      roleIds: sql<number[]>`${policy}->'roleIds'`,
      assigned: enrollments.assigned,
      revoked: enrollments.revoked,
      percent: enrollments.percent,
      resume: sql<string | null>`${enrollments.progress}->>'resumeId'`,
    })
    .from(courses)
    .leftJoin(core_users, eq(courses.authorId, core_users.id))
    .leftJoin(ratings, eq(courses.id, ratings.courseId))
    .leftJoin(counts, eq(courses.id, counts.courseId))
    .innerJoin(
      releases,
      and(
        eq(courses.id, releases.courseId),
        eq(releases.version, courses.publishedVersion),
      ),
    )
    .leftJoin(
      enrollments,
      and(
        eq(courses.id, enrollments.courseId),
        eq(enrollments.userId, viewer?.id ?? 0),
      ),
    )
    .leftJoin(
      pinned,
      and(
        eq(pinned.courseId, courses.id),
        eq(pinned.version, enrollments.version),
      ),
    )
    .where(
      or(
        sql`${policy}->>'visibility' = 'public'`,
        eq(enrollments.revoked, false),
        viewer
          ? and(
              isNull(enrollments.id),
              sql`${policy}->>'access'='role' and ${policy}->>'visibility'='private'`,
            )
          : undefined,
      ),
    )
    .orderBy(
      filters.mine ? desc(enrollments.updatedAt) : desc(releases.publishedAt),
      desc(courses.id),
    );
  const visible = rows.flatMap(
    ({
      roleIds,
      assigned,
      revoked,
      percent,
      resume,
      categoryId,
      author,
      ...row
    }) => {
      if (categoryId && !categoryIds.has(categoryId)) return [];
      const access = accessTo(
        { ...row, roleIds },
        viewer,
        assigned === null ? null : { assigned, revoked: !!revoked },
      );
      if (!access.visible || (assigned !== null && !access.enrolled)) return [];
      return [
        {
          ...row,
          categoryId: categoryId ?? undefined,
          author: author ?? undefined,
          canEnroll: access.canEnroll,
          enrolled: access.enrolled,
          progress: percent ?? 0,
          resumeId: resume ?? undefined,
        },
      ];
    },
  );
  const result = filterCatalog(visible, categories, filters);
  const page = result.courses;
  if (page.length) {
    const covers = await db
      .select({
        id: releases.courseId,
        version: releases.version,
        cover: sql<string | null>`${releases.content}->>'cover'`,
      })
      .from(releases)
      .where(
        and(
          inArray(
            releases.courseId,
            page.map(c => c.id),
          ),
          or(
            ...page.map(c =>
              and(eq(releases.courseId, c.id), eq(releases.version, c.version)),
            ),
          ),
        ),
      );
    const byId = new Map(covers.map(c => [c.id, c.cover]));
    for (const course of page) course.cover = byId.get(course.id) ?? undefined;
  }
  return {
    ...result,
    levels: [...new Set(visible.map(c => c.level).filter(Boolean))].sort(),
    languages: [...new Set(visible.map(c => c.locale))].sort(),
  };
};
