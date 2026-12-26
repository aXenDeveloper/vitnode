import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, desc, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AdminAction, AdminState } from "@/contracts";

import {
  course_courses as courses,
  course_instructors as team,
  course_enrollments as members,
  course_attempts as attempts,
} from "@/database/courses";
import { roleSettings } from "@/role-settings";

import { teachingAccess, teachingPermissions } from "./permissions";

const match = (courseId: number, userId: number) =>
  and(eq(team.courseId, courseId), eq(team.userId, userId));

/** Check an explicit editing assignment in the ordinary member session. */
export const canEditCourse = async (c: Context, courseId: number) => {
  const id = c.get("user")?.id;
  if (!id) return false;
  const [assignment] = await c
    .get("db")
    .select({ role: team.role })
    .from(team)
    .where(match(courseId, id));
  return (
    !!assignment && teachingPermissions(assignment.role).includes("manage")
  );
};

export const teachingDashboard = async (
  c: Context,
  actorId: number,
): Promise<AdminState> => {
  const db = c.get("db");
  const [create, assigned] = await Promise.all([
    getRoleSetting(c, roleSettings.teaching.create),
    db
      .select({
        id: courses.id,
        title: sql<string>`${courses.draft}->>'title'`,
        role: team.role,
        revision: courses.revision,
        version: courses.publishedVersion,
        learners: sql<number>`count(distinct ${members.id})::int`,
        completed: sql<number>`(count(distinct ${members.id}) filter (where ${members.percent}=100))::int`,
        pending: sql<number>`count(${attempts.id})::int`,
      })
      .from(team)
      .innerJoin(courses, eq(courses.id, team.courseId))
      .leftJoin(
        members,
        and(eq(members.courseId, team.courseId), eq(members.revoked, false)),
      )
      .leftJoin(
        attempts,
        and(
          eq(attempts.enrollmentId, members.id),
          eq(attempts.active, false),
          sql`${attempts.work}->>'finished' is not null and ${attempts.work}->>'finalScore' is null`,
        ),
      )
      .where(eq(team.userId, actorId))
      .groupBy(courses.id, team.role)
      .orderBy(desc(courses.id)),
  ]);
  return {
    permissions: create ? ["create"] : [],
    courses: assigned.map(
      ({
        role,
        id,
        title,
        revision,
        version,
        learners,
        completed,
        pending,
      }) => {
        const base = { role, id, title, revision, version };
        if (role === "editor") return base;
        if (role === "grader") return { ...base, pending };
        return { ...base, learners, completed, pending };
      },
    ),
  };
};

/** Hold a share lock across a write so that revocation cannot race a grade or publication. */
export const assignedPermissions = async (
  db: ContentDatabase,
  actorId: number,
  action: Exclude<AdminAction, { type: "list" }>,
  lock = false,
) => {
  if (!action.courseId) throw new HTTPException(403);
  const query = db
    .select({ role: team.role })
    .from(team)
    .where(match(action.courseId, actorId));
  const [assignment] = await (lock ? query.for("share") : query);
  if (!assignment) throw new HTTPException(404);
  const permissions = teachingPermissions(assignment.role);
  if (!teachingAccess(permissions, action)) throw new HTTPException(403);
  return permissions;
};

export const teamMembers = async (db: ContentDatabase, courseId: number) =>
  db
    .select({ userId: team.userId, name: core_users.name, role: team.role })
    .from(team)
    .innerJoin(core_users, eq(team.userId, core_users.id))
    .where(eq(team.courseId, courseId))
    .orderBy(core_users.name, team.userId);

export const searchMembers = async (db: ContentDatabase, query: string) =>
  db
    .select({ userId: core_users.id, name: core_users.name })
    .from(core_users)
    .where(sql`strpos(lower(${core_users.name}), lower(${query})) = 1`)
    .orderBy(core_users.name, core_users.id)
    .limit(10);

export const updateTeam = async (
  tx: ContentDatabase,
  actorId: number,
  action: Extract<AdminAction, { type: "assignInstructor" }>,
  member: boolean,
) => {
  const { courseId, userId, role } = action;
  if (member && actorId === userId) throw new HTTPException(403);
  const [user] = await tx
    .select({ id: core_users.id })
    .from(core_users)
    .where(eq(core_users.id, userId));
  if (!user) throw new HTTPException(404);
  const [current] = await tx
    .select({ role: team.role })
    .from(team)
    .where(match(courseId, userId))
    .for("update");
  if (current?.role === "owner") throw new HTTPException(403);
  if (role === null) {
    await tx.delete(team).where(match(courseId, userId));
  } else {
    await tx
      .insert(team)
      .values({ courseId, userId, role })
      .onConflictDoUpdate({
        target: [team.courseId, team.userId],
        set: { role },
      });
  }
};
