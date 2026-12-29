import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { eq } from "drizzle-orm";

import {
  course_courses as courses,
  course_reviews as reviews,
  course_instructors as instructors,
  course_enrollments as enrollments,
  course_attempts as attempts,
} from "@/database/courses";

/** Only a member's own responses are exported, never the frozen marking guide. */
export const coursePersonalData = definePersonalData({
  export: async ({ c, userId }) => {
    const db = c.get("db");
    const [teaching, courseReviews, memberships, submissions] =
      await Promise.all([
        db.select().from(instructors).where(eq(instructors.userId, userId)),
        db.select().from(reviews).where(eq(reviews.userId, userId)),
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
    return { teaching, courseReviews, memberships, submissions };
  },
  erase: async ({ tx, userId }) => {
    await tx.delete(instructors).where(eq(instructors.userId, userId));
    await tx.delete(reviews).where(eq(reviews.userId, userId));
    await tx.delete(enrollments).where(eq(enrollments.userId, userId));
    await tx
      .update(courses)
      .set({ authorId: null })
      .where(eq(courses.authorId, userId));
  },
});
