import type { ContentDatabase } from "@vitnode/api/content/server";

import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { Card, CourseDraft } from "@/contracts";

import {
  course_courses as courses,
  course_enrollments as enrollments,
  course_releases as releases,
} from "@/database/courses";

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
): Promise<Card[]> => {
  const pinned = alias(releases, "pinned");
  const policy = releases.content;
  const display = sql`coalesce(${pinned.content},${policy})`;
  const rows = await db
    .select({
      id: courses.id,
      version: sql<number>`coalesce(${enrollments.version},${courses.publishedVersion})`,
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
    .orderBy(desc(enrollments.id), desc(courses.id));
  return rows.flatMap(
    ({ roleIds, assigned, revoked, percent, resume, ...row }) => {
      const access = accessTo(
        { ...row, roleIds },
        viewer,
        assigned === null ? null : { assigned, revoked: !!revoked },
      );
      if (!access.visible || (assigned !== null && !access.enrolled)) return [];
      return [
        {
          ...row,
          canEnroll: access.canEnroll,
          enrolled: access.enrolled,
          progress: percent ?? 0,
          resumeId: resume ?? undefined,
        },
      ];
    },
  );
};
