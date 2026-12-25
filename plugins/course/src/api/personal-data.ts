import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { eq } from "drizzle-orm";

import {
  course_courses as courses,
  course_enrollments as enrollments,
  course_attempts as attempts,
} from "@/database/courses";

/** Only a member's own responses are exported, never the frozen marking guide. */
export const coursePersonalData = definePersonalData({
  export: async ({ c, userId }) => {
    const db = c.get("db");
    const [memberships, submissions] = await Promise.all([
      db.select().from(enrollments).where(eq(enrollments.userId, userId)),
      db
        .select({
          courseId: enrollments.courseId,
          itemId: attempts.itemId,
          work: attempts.work,
        })
        .from(attempts)
        .innerJoin(enrollments, eq(enrollments.id, attempts.enrollmentId))
        .where(eq(enrollments.userId, userId)),
    ]);
    return { memberships, submissions };
  },
  erase: async ({ tx, userId }) => {
    await tx.delete(enrollments).where(eq(enrollments.userId, userId));
    await tx
      .update(courses)
      .set({ authorId: null })
      .where(eq(courses.authorId, userId));
  },
});
