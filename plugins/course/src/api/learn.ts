import type { ContentDatabase } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { getUserRoleIds } from "@vitnode/api/lib/check-staff-permission";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { LearnerAction, LearnerState, Question, Item } from "@/contracts";

import {
  course_courses as courses,
  course_enrollments as members,
  course_attempts as attempts,
  course_releases as releases,
} from "@/database/courses";
import { course_instructors } from "@/database/courses";
import { roleSettings } from "@/role-settings";

import {
  accessTo,
  cardOf,
  catalog,
  type Viewer,
  type Enrollment,
} from "./access";
import { requestHint } from "./ai";
import {
  assertCategory,
  opinions,
  visibleCategories,
  readCategories,
} from "./discovery";
import {
  activeOf,
  advance,
  bankOf,
  emptyProgress,
  expire,
  historyOf,
  itemsOf,
  nextRequiredIndex,
  recordResult,
  requiredProgress,
  reviewsOf,
  startedWork,
} from "./engine";
import { courseChangedEvent } from "./event-definitions";
import { finishLesson, lessonView, outlineOf, practice } from "./lesson";

type Action = Exclude<LearnerAction, { type: "catalog" }>;
type Attempt = typeof attempts.$inferSelect;
type Change = "completed" | "enrolled" | "submitted";
const itemOf = (items: Map<string, Item>, id: string) => {
  const item = items.get(id);
  if (!item) throw new HTTPException(404);
  return item;
};

const loadEnrollment = async (
  tx: ContentDatabase,
  viewer: Viewer,
  action: Action,
) => {
  const { courseId } = action;
  const [current] = await tx
    .select({ version: releases.version, content: releases.content })
    .from(courses)
    .innerJoin(
      releases,
      and(
        eq(courses.id, releases.courseId),
        eq(releases.version, courses.publishedVersion),
      ),
    )
    .where(eq(courses.id, courseId))
    .for("share", { of: courses });
  if (!current) throw new HTTPException(404);
  await assertCategory(tx, current.content.categoryId, viewer);
  const userId = viewer?.id;
  if (!userId && action.type !== "view" && action.type !== "opinions")
    throw new HTTPException(401);
  const readMember = async () =>
    userId
      ? (
          await tx
            .select()
            .from(members)
            .where(
              and(eq(members.courseId, courseId), eq(members.userId, userId)),
            )
            .for("update")
        )[0]
      : undefined;
  let member = await readMember();
  let access = accessTo(current.content, viewer, member);
  if (!access.visible) throw new HTTPException(404);
  let enrolled = false;
  if (action.type === "enroll" && userId && access.canEnroll) {
    const [created] = await tx
      .insert(members)
      .values({
        courseId,
        userId,
        version: current.version,
        progress: emptyProgress(),
      })
      .onConflictDoNothing()
      .returning();
    enrolled = !!created;
    member = created ?? (await readMember());
    access = accessTo(current.content, viewer, member);
  }
  if (!access.enrolled) {
    if (action.type !== "opinions" && (action.type !== "view" || action.itemId))
      throw new HTTPException(403);
    member = undefined;
  }
  const assigned =
    member && member.version !== current.version
      ? (
          await tx
            .select({ content: releases.content, version: releases.version })
            .from(releases)
            .where(
              and(
                eq(releases.courseId, courseId),
                eq(releases.version, member.version),
              ),
            )
        )[0]
      : current;
  if (!assigned) throw new HTTPException(404);
  return {
    member,
    access,
    enrolled,
    draft: {
      ...assigned.content,
      categoryId: current.content.categoryId,
      reviewsMode: current.content.reviewsMode,
      ai: current.content.ai && assigned.content.ai,
    },
    version: assigned.version,
  };
};

const begin = async (
  tx: ContentDatabase,
  member: Enrollment,
  item: Item,
  action: Extract<Action, { type: "start" }>,
  now: number,
) => {
  if (item.type === "lesson") throw new HTTPException(400);
  const enrollmentId = member.id;
  const [duplicate] = await tx
    .select({ id: attempts.id })
    .from(attempts)
    .where(
      and(
        eq(attempts.enrollmentId, enrollmentId),
        eq(attempts.requestId, action.requestId),
      ),
    );
  if (duplicate) return undefined;
  if (item.maxAttempts) {
    const [row] = await tx
      .select({ value: count() })
      .from(attempts)
      .where(
        and(
          eq(attempts.enrollmentId, enrollmentId),
          eq(attempts.itemId, item.id),
          sql`${attempts.work}->>'finished' is not null`,
        ),
      );
    if (row.value >= item.maxAttempts) throw new HTTPException(409);
  }
  const [started] = await tx
    .insert(attempts)
    .values({
      enrollmentId,
      itemId: item.id,
      requestId: action.requestId,
      work: startedWork(item, now, member.extraSeconds, action.requestId),
    })
    .returning();
  return started;
};

const transact = async (
  tx: ContentDatabase,
  viewer: Viewer,
  action: Action,
) => {
  const { member, access, enrolled, draft, version } = await loadEnrollment(
    tx,
    viewer,
    action,
  );
  const { courseId } = action;
  const p = member?.progress ?? emptyProgress();
  const extra = member?.extraSeconds ?? 0;
  const bank = bankOf(draft);
  const items = itemsOf(draft);
  const byId = new Map(items.map(item => [item.id, item]));
  const selected =
    "itemId" in action && action.itemId
      ? itemOf(byId, action.itemId)
      : undefined;
  let active: Attempt | undefined = member
    ? (
        await tx
          .select()
          .from(attempts)
          .where(
            and(
              eq(attempts.enrollmentId, member.id),
              eq(attempts.active, true),
            ),
          )
          .limit(1)
      )[0]
    : undefined;
  const now = Date.now();
  const state: LearnerState = { courses: [], now: new Date(now).toISOString() };
  const changes: Change[] = enrolled ? ["enrolled"] : [];
  let hint: Question | undefined;
  let dirty = false;
  if (member && active) {
    const assessment = itemOf(byId, active.itemId);
    const old = active.work.revision;
    if (
      "attemptId" in action &&
      active.id === action.attemptId &&
      assessment.id === action.itemId
    )
      advance(active.work, assessment, bank, action, now);
    else expire(active.work, assessment, now);
    if (active.work.revision !== old) {
      dirty = true;
      const closed = active.work.finished !== null;
      if (closed) {
        const result = historyOf(
          active.work,
          assessment,
          bank,
          active.id,
          version,
        );
        active.work.finalScore = result.passed === null ? null : result.score;
        recordResult(p, result, items);
        changes.push("submitted");
      }
      await tx
        .update(attempts)
        .set({ work: active.work, active: !closed, updatedAt: new Date(now) })
        .where(eq(attempts.id, active.id));
      if (closed) active = undefined;
    }
  }
  if (active && selected && active.itemId !== selected.id)
    throw new HTTPException(403);
  if (
    member &&
    selected &&
    action.type !== "view" &&
    !("attemptId" in action)
  ) {
    const outline = outlineOf(draft, p, extra, true)
      .flatMap(s => s.items)
      .find(o => o.id === selected.id);
    if (outline?.locked) throw new HTTPException(403);
    switch (action.type) {
      case "bookmark":
        if (!selected.blocks.some(b => b.id === action.blockId))
          throw new HTTPException(400);
        p.resumeId = selected.id;
        p.blockId = action.blockId;
        dirty = true;
        break;
      case "complete":
        if (!p.completed.includes(selected.id)) {
          finishLesson(selected, p);
          p.resumeId = items[nextRequiredIndex(items, p)]?.id;
          p.blockId = undefined;
          dirty = true;
        }
        break;
      case "practice":
      case "hint": {
        if (active) throw new HTTPException(403);
        const result = practice(draft, bank, items, selected, p, action);
        hint = result.question;
        state.feedback = result.feedback;
        dirty = true;
        break;
      }
      case "start":
        if (active && active.itemId !== selected.id)
          throw new HTTPException(409);
        if (!active) {
          active = await begin(tx, member, selected, action, now);
          if (active) {
            p.resumeId = selected.id;
            p.blockId = undefined;
            dirty = true;
          }
        }
        break;
    }
  }
  if (member && dirty) {
    const percent = requiredProgress(items, p);
    if (percent === 100 && member.percent !== 100) changes.push("completed");
    member.percent = percent;
    await tx
      .update(members)
      .set({ progress: p, percent, updatedAt: new Date(now) })
      .where(eq(members.id, member.id));
  }
  const sections = outlineOf(draft, p, extra, access.enrolled, active?.itemId);
  state.course = {
    ...cardOf(draft, courseId, version, access, member),
    sections,
    ai: !!member && draft.ai && !active,
    resumeBlockId: p.blockId,
  };
  if (member) {
    if (active) {
      state.course.resumeId = active.itemId;
      if (!selected || active.itemId === selected.id)
        state.active = activeOf(
          active.work,
          itemOf(byId, active.itemId),
          bank,
          active.id,
        );
    }
    if (selected) {
      const outline = sections
        .flatMap(s => s.items)
        .find(o => o.id === selected.id);
      if (!outline || outline.locked) throw new HTTPException(403);
      state.item = lessonView(outline, selected, bank, p);
    }
    state.reviews = active ? [] : reviewsOf(draft, bank, items, p);
    if (!active && selected?.type !== "lesson") {
      // Summarize the selected test before limiting detailed answers. The course
      // overview only needs its recent history across all assessments.
      const past = await tx
        .select({
          id: attempts.id,
          work: attempts.work,
          itemId: attempts.itemId,
          total: selected
            ? sql<number>`(count(*) over ())::int`
            : sql<number>`0`,
          best: selected
            ? sql<
                number | null
              >`max((${attempts.work}->>'finalScore')::int) over ()`
            : sql<number | null>`null`,
        })
        .from(attempts)
        .where(
          and(
            eq(attempts.enrollmentId, member.id),
            eq(attempts.active, false),
            selected ? eq(attempts.itemId, selected.id) : undefined,
            sql`${attempts.work}->>'finished' is not null`,
          ),
        )
        .orderBy(desc(attempts.id))
        .limit(100);
      if (selected)
        state.attemptSummary = {
          count: past[0]?.total ?? 0,
          best: past[0]?.best ?? null,
        };
      state.history = past.map(row =>
        historyOf(row.work, itemOf(byId, row.itemId), bank, row.id, version),
      );
    } else state.history = [];
  }
  if (!selected && !active && draft.reviewsMode !== "off")
    state.opinions = await opinions(
      tx,
      courseId,
      viewer,
      access.enrolled,
      draft.reviewsMode,
      action,
    );
  else if (action.type === "rate" || action.type === "opinions")
    throw new HTTPException(403);
  return { state, changes, hint, locale: draft.locale };
};

/** Each enrollment serializes work across tabs. External callbacks never hold a transaction open. */
export const learn = async (
  c: Context,
  action: LearnerAction,
): Promise<LearnerState> => {
  const received = Date.now();
  const user = c.get("user");
  const viewer = user
    ? { id: user.id, roles: await getUserRoleIds(c, user) }
    : null;
  const db = c.get("db");
  if (action.type === "catalog") {
    const [rows, create, assignment] = await Promise.all([
      readCategories(db),
      viewer ? getRoleSetting(c, roleSettings.teaching.create) : false,
      viewer
        ? db
            .select({ id: course_instructors.courseId })
            .from(course_instructors)
            .where(eq(course_instructors.userId, viewer.id))
            .limit(1)
        : [],
    ]);
    const categories = visibleCategories(rows, viewer);
    const { courses, ...details } = await catalog(
      db,
      viewer,
      categories,
      action.filters ?? {},
    );
    return {
      courses,
      discovery: {
        ...details,
        categories,
        teaching: create || assignment.length > 0,
      },
      now: new Date().toISOString(),
    };
  }
  const { state, changes, hint, locale } = await db.transaction(
    async tx => await transact(tx, viewer, action),
  );
  // A submission must reach event listeners before its resulting completion.
  if (viewer)
    for (const change of changes)
      await c.get("events").emit(courseChangedEvent, {
        actorId: viewer.id,
        courseId: action.courseId,
        change,
      });
  if (hint && action.type === "hint") {
    // All access and quota checks already succeeded. An unavailable provider
    // must not replace the authored hints or make the lesson unusable.
    try {
      state.hint = await requestHint(c, hint, action.answer, locale);
    } catch (error) {
      if (
        error instanceof HTTPException &&
        [401, 403, 429].includes(error.status)
      )
        throw error;
      state.hint = undefined;
    }
  }
  if (state.active?.deadline) {
    const sent = Date.now();
    state.now = new Date(sent).toISOString();
    state.processingMs = Math.max(0, sent - received);
  }
  return state;
};
