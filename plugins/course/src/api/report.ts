import type { ContentDatabase } from "@vitnode/api/content/server";

import { core_users } from "@vitnode/api/database/users";
import {
  and,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { AdminAction, Student } from "@/contracts";

import {
  course_enrollments as members,
  course_attempts as attempts,
  course_releases as releases,
} from "@/database/courses";

import { bankOf, historyOf, itemsOf } from "./engine";

type Report = Extract<AdminAction, { type: "report" }>;
const dateBound = (s: string, end: boolean) => {
  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(s)
      ? s + (end ? "T23:59:59.999Z" : "T00:00:00Z")
      : s,
  );
  if (Number.isNaN(date.valueOf())) throw new HTTPException(400);
  return date;
};

const cell = (value: number | string) => {
  const plain = String(value);
  const content = /^\s*[=+@-]/.test(plain) ? "'" + plain : plain;
  return '"' + content.replaceAll('"', '""') + '"';
};

/** One row per submission, no free-text answers, feedback or answer keys. */
export const csvOf = (students: Student[]) => {
  const lines = [
    [
      "Member ID",
      "Name",
      "Edition",
      "Progress (%)",
      "Last activity",
      "Access",
      "Attempt",
      "Assessment",
      "Score",
      "Maximum",
      "Result",
      "Finished",
    ]
      .map(cell)
      .join(","),
  ];
  for (const student of students) {
    const first = [
      student.userId,
      student.name,
      student.version,
      student.progress,
      student.lastActive,
      student.revoked ? "revoked" : "active",
    ];
    if (!student.history.length)
      lines.push([...first, "", "", "", "", "", ""].map(cell).join(","));
    for (const entry of student.history)
      lines.push(
        [
          ...first,
          entry.id,
          entry.title,
          entry.score,
          entry.max,
          entry.passed === null
            ? "pending"
            : entry.passed
              ? "passed"
              : "failed",
          entry.finishedAt,
        ]
          .map(cell)
          .join(","),
      );
  }
  return lines.join("\r\n");
};

export const report = async (
  db: ContentDatabase,
  action: Report,
  showGrades: boolean,
) => {
  const { courseId, from, to, version, csv, page } = action;
  const start = from ? dateBound(from, false) : undefined;
  const end = to ? dateBound(to, true) : undefined;
  if (start && end && start > end) throw new HTTPException(400);
  // A later visit outside the selected period must not hide an earlier submission.
  const withinPeriod = and(
    start
      ? sql`(${attempts.work}->>'finished')::bigint >= ${start.valueOf()}`
      : undefined,
    end
      ? sql`(${attempts.work}->>'finished')::bigint <= ${end.valueOf()}`
      : undefined,
  );
  const filter = and(
    eq(members.courseId, courseId),
    version ? eq(members.version, version) : undefined,
    withinPeriod
      ? or(
          and(
            start ? gte(members.updatedAt, start) : undefined,
            end ? lte(members.updatedAt, end) : undefined,
          ),
          showGrades
            ? exists(
                db
                  .select({ id: attempts.id })
                  .from(attempts)
                  .where(
                    and(eq(attempts.enrollmentId, members.id), withinPeriod),
                  ),
              )
            : undefined,
        )
      : undefined,
  );
  const [{ total }] = await db
    .select({ total: count() })
    .from(members)
    .where(filter);
  if (csv && total > 5000) throw new HTTPException(400);
  const rows = await db
    .select({
      id: members.id,
      userId: members.userId,
      name: core_users.name,
      version: members.version,
      progress: members.percent,
      lastActive: members.updatedAt,
      extraSeconds: members.extraSeconds,
      revoked: members.revoked,
    })
    .from(members)
    .innerJoin(core_users, eq(core_users.id, members.userId))
    .where(filter)
    .orderBy(desc(members.id))
    .offset(csv ? 0 : (page - 1) * 25)
    .limit(csv ? 5000 : 25);
  const students: Student[] = rows.map(({ id: _, lastActive, ...row }) => ({
    ...row,
    lastActive: lastActive.toISOString(),
    history: [],
  }));
  if (showGrades && rows.length) {
    const byId = new Map(rows.map((row, i) => [row.id, students[i]]));
    const editions = await db
      .select({ version: releases.version, content: releases.content })
      .from(releases)
      .where(
        and(
          eq(releases.courseId, courseId),
          inArray(releases.version, [...new Set(rows.map(r => r.version))]),
        ),
      );
    const guides = new Map(
      editions.map(r => [
        r.version,
        {
          bank: bankOf(r.content),
          items: new Map(itemsOf(r.content).map(i => [i.id, i])),
        },
      ]),
    );
    const past = await db
      .select()
      .from(attempts)
      .where(
        and(
          inArray(attempts.enrollmentId, [...byId.keys()]),
          eq(attempts.active, false),
          sql`${attempts.work}->>'finished' is not null`,
          withinPeriod,
        ),
      )
      .orderBy(desc(attempts.id));
    for (const row of past) {
      const student = byId.get(row.enrollmentId);
      if (!student) continue;
      const guide = guides.get(student.version);
      const item = guide?.items.get(row.itemId);
      if (!item || !guide) throw new HTTPException(409);
      const entry = historyOf(
        row.work,
        item,
        guide.bank,
        row.id,
        student.version,
      );
      if (csv) entry.results = [];
      student.history.push(entry);
    }
  }
  return csv ? { total, csv: csvOf(students) } : { total, students };
};
