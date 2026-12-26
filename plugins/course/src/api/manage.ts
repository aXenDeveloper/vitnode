import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { core_users } from "@vitnode/api/database/users";
import { checkStaffPermission } from "@vitnode/api/lib/check-staff-permission";
import { and, desc, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AdminAction, AdminState } from "@/contracts";

import {
  course_courses as courses,
  course_enrollments as members,
  course_attempts as attempts,
  course_releases as releases,
} from "@/database/courses";
import { staffPermissions } from "@/staff-permissions";
import { validatePublication } from "@/validation";

import {
  bankOf,
  emptyProgress,
  historyOf,
  itemsOf,
  questionOf,
  recordResult,
  requiredProgress,
} from "./engine";
import {
  courseChangedEvent,
  courseGradedNotification,
} from "./event-definitions";
import { staffAccess } from "./permissions";
import { report } from "./report";

type Course = typeof courses.$inferSelect;
type Save = Extract<AdminAction, { type: "save" }>;
type Grade = Extract<AdminAction, { type: "grade" }>;
type Assignment = Extract<AdminAction, { type: "grant" | "revoke" }>;

const summary = ({
  id,
  revision,
  publishedVersion: version,
  draft,
}: Course) => ({ id, revision, version, draft });

const save = async (
  tx: ContentDatabase,
  action: Save,
  authorId: number,
  all: boolean,
) => {
  const { draft, publish, courseId, revision } = action;
  if (publish && validatePublication(draft).length)
    throw new HTTPException(400);
  if (!courseId && revision !== 0) throw new HTTPException(409);
  const [row] = courseId
    ? await tx
        .update(courses)
        .set({
          draft,
          revision: revision + 1,
          updatedAt: new Date(),
          publishedVersion: publish
            ? sql`${courses.publishedVersion}+1`
            : undefined,
        })
        .where(
          and(
            eq(courses.id, courseId),
            eq(courses.revision, revision),
            all ? undefined : eq(courses.authorId, authorId),
          ),
        )
        .returning()
    : await tx
        .insert(courses)
        .values({ authorId, draft, publishedVersion: publish ? 1 : 0 })
        .returning();
  if (!row) throw new HTTPException(409);
  if (publish)
    await tx.insert(releases).values({
      courseId: row.id,
      version: row.publishedVersion,
      content: draft,
    });
  return row;
};

const assign = async (
  tx: ContentDatabase,
  course: Course,
  action: Assignment,
) => {
  const { userId, courseId } = action;
  if (!course.publishedVersion) throw new HTTPException(409);
  if (action.type === "grant") {
    const [user] = await tx
      .select({ id: core_users.id })
      .from(core_users)
      .where(eq(core_users.id, userId));
    if (!user) throw new HTTPException(404);
    const grant = {
      extraSeconds: action.extraSeconds,
      assigned: true,
      revoked: false,
    };
    await tx
      .insert(members)
      .values({
        courseId,
        userId,
        version: course.publishedVersion,
        progress: emptyProgress(),
        ...grant,
      })
      .onConflictDoUpdate({
        target: [members.userId, members.courseId],
        set: grant,
      });
  } else {
    const [member] = await tx
      .update(members)
      .set({ revoked: true, assigned: false })
      .where(
        and(
          eq(members.courseId, courseId),
          eq(members.userId, userId),
          eq(members.revoked, false),
        ),
      )
      .returning({ id: members.id });
    if (!member) throw new HTTPException(404);
    // A voided attempt has no finish time. It cannot count toward the retry limit.
    await tx
      .update(attempts)
      .set({ active: false, updatedAt: new Date() })
      .where(
        and(eq(attempts.enrollmentId, member.id), eq(attempts.active, true)),
      );
  }
};

const grade = async (tx: ContentDatabase, action: Grade) => {
  const { attemptId, courseId, questionId, feedback, points, revision } =
    action;
  if (!feedback.trim()) throw new HTTPException(400);
  // Same lock order as learner writes: enrollment, then submission. Read the
  // submission again after acquiring the lock to observe any concurrent edit.
  const [member] = await tx
    .select({
      id: members.id,
      progress: members.progress,
      userId: members.userId,
      version: members.version,
      percent: members.percent,
    })
    .from(members)
    .innerJoin(attempts, eq(attempts.enrollmentId, members.id))
    .where(and(eq(members.courseId, courseId), eq(attempts.id, attemptId)))
    .for("update", { of: members });
  if (!member) throw new HTTPException(404);
  const [attempt] = await tx
    .select()
    .from(attempts)
    .where(eq(attempts.id, attemptId));
  if (
    !attempt ||
    attempt.active ||
    attempt.work.finished === null ||
    attempt.work.revision !== revision
  )
    throw new HTTPException(409);
  const [release] = await tx
    .select()
    .from(releases)
    .where(
      and(
        eq(releases.courseId, courseId),
        eq(releases.version, member.version),
      ),
    );
  const items = itemsOf(release.content);
  const item = items.find(i => i.id === attempt.itemId);
  const bank = bankOf(release.content);
  const row = attempt.work.rows.find(r => r.questionId === questionId);
  const target = item?.questions.find(q => q.questionId === questionId);
  if (
    !item ||
    !target ||
    !row?.answer.some(v => v.trim()) ||
    questionOf(bank, questionId).type !== "open" ||
    points > target.points
  )
    throw new HTTPException(400);
  const previous = historyOf(
    attempt.work,
    item,
    bank,
    attemptId,
    member.version,
  );
  row.grades ??= [];
  row.grades.push({ at: Date.now(), feedback, points });
  attempt.work.revision++;
  const result = historyOf(attempt.work, item, bank, attemptId, member.version);
  attempt.work.finalScore = result.passed === null ? null : result.score;
  await tx
    .update(attempts)
    .set({ work: attempt.work, updatedAt: new Date() })
    .where(eq(attempts.id, attemptId));
  const p = member.progress;
  if (previous.passed && !result.passed) {
    const others = await tx
      .select({ id: attempts.id, work: attempts.work })
      .from(attempts)
      .where(
        and(
          eq(attempts.enrollmentId, member.id),
          eq(attempts.itemId, item.id),
          eq(attempts.active, false),
        ),
      );
    if (
      !others.some(
        a =>
          a.work.finished !== null &&
          historyOf(a.work, item, bank, a.id, member.version).passed,
      )
    )
      p.completed = p.completed.filter(id => id !== item.id);
  }
  recordResult(p, result, items);
  const percent = requiredProgress(items, p);
  await tx
    .update(members)
    .set({ progress: p, percent })
    .where(eq(members.id, member.id));
  return {
    userId: member.userId,
    notify: result.passed !== null && previous.passed === null,
    completed: percent === 100 && member.percent !== 100,
  };
};

const grants = async (c: Context) => {
  const refs = Object.values(staffPermissions.admin.courses);
  const allowed = await Promise.all(
    refs.map(
      async ref =>
        await checkStaffPermission(c, {
          type: "admin",
          plugin: ref.plugin,
          module: ref.module,
          permission: ref.permission,
        }),
    ),
  );
  return refs.flatMap((ref, index) => (allowed[index] ? [ref.permission] : []));
};

/** The route requires editorial access. Participant records, marking and export have additional gates. */
export const manage = async (
  c: Context,
  action: AdminAction,
): Promise<AdminState> => {
  const actorId = c.get("admin")?.user.id;
  const permissions = await grants(c);
  const access = staffAccess(permissions, action);
  if (!actorId || !access.granted) throw new HTTPException(403);
  const scope = access.all ? undefined : eq(courses.authorId, actorId);
  const db = c.get("db");
  const state: AdminState = { permissions, courses: [] };
  if (action.type === "list") {
    state.courses = await db
      .select({
        id: courses.id,
        title: sql<string>`${courses.draft}->>'title'`,
        revision: courses.revision,
        version: courses.publishedVersion,
      })
      .from(courses)
      .where(scope)
      .orderBy(desc(courses.id));
    return state;
  }
  const announce = async (
    courseId: number,
    change:
      | "created"
      | "updated"
      | "published"
      | "enrolled"
      | "revoked"
      | "graded"
      | "completed",
  ) => {
    await c
      .get("events")
      .emit(courseChangedEvent, { actorId, courseId, change });
  };
  const audit = async (
    id: number,
    change:
      | "created"
      | "updated"
      | "published"
      | "enrolled"
      | "revoked"
      | "graded"
      | "exported",
  ) => {
    await c.get("audit").record({
      action: `course.${change}`,
      area: "admin",
      target: { id, type: change === "graded" ? "attempt" : "course" },
    });
  };
  if (action.type === "save") {
    const result = await db.transaction(
      async tx => await save(tx, action, actorId, access.all),
    );
    const change = action.publish
      ? "published"
      : action.courseId
        ? "updated"
        : "created";
    await audit(result.id, change);
    await announce(result.id, change);
    state.course = summary(result);
    return state;
  }
  const { courseId } = action;
  const [course] = await db
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), scope));
  if (!course) throw new HTTPException(404);
  state.course = summary(course);
  switch (action.type) {
    case "edit":
      break;
    case "grant":
    case "revoke": {
      await db.transaction(async tx => await assign(tx, course, action));
      const change = action.type === "grant" ? "enrolled" : "revoked";
      await audit(courseId, change);
      await announce(courseId, change);
      break;
    }
    case "grade": {
      const result = await db.transaction(async tx => await grade(tx, action));
      await audit(action.attemptId, "graded");
      await announce(courseId, "graded");
      if (result.completed) await announce(courseId, "completed");
      if (result.notify)
        await c.get("notifications").publish({
          type: courseGradedNotification,
          data: {},
          recipients: [result.userId],
          idempotencyKey: `course.graded:${action.attemptId}`,
        });
      break;
    }
    case "report": {
      const data = await report(db, action, access.grades);
      if (action.csv) await audit(courseId, "exported");
      return { ...state, ...data };
    }
  }
  return state;
};
