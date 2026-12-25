import type {
  AdminState,
  LearnerAction,
  LearnerState,
} from "../../plugins/course/src/contracts";

import { demoCourse } from "../../plugins/course/src/demo";
import { api } from "./lib/client";
import { defineDemoModule } from "./types";

const adminPath = api("@vitnode/course", "/admin/state");
const learnPath = api("@vitnode/course", "/course/state");

/** A complete course with one finished and one interrupted lesson. */
export const courseDemo = defineDemoModule<{ courseId?: number }>({
  id: "course",
  description:
    "A Polish percentages course with practice, timed assessment and a learner’s progress",
  path: "/courses",
  initialState: () => ({}),
  async seed({ admin, members, save, log }, state) {
    const check = await admin.request<AdminState>(adminPath, {
      method: "POST",
      body: { type: "list" },
    });
    if (check.status === 404) {
      log("Course is not installed. Skipping the course sample.");
      return;
    }
    if (!check.ok)
      throw new Error("Course demo needs the Manage courses permission.");
    const existing = check.data.courses.find(c => c.title === demoCourse.title);
    if (existing) {
      log("A course with the sample title already exists. Skipping it.");
      return;
    }
    const result = await admin.send<AdminState>(adminPath, {
      method: "POST",
      body: { type: "save", revision: 0, publish: true, draft: demoCourse },
    });
    const courseId = result.course?.id;
    if (!courseId) throw new Error("The new course has no ID.");
    state.courseId = courseId;
    await save();
    const member = members.find(m => m.handle !== "staff");
    if (!member) return;
    const send = async (body: LearnerAction) =>
      await member.client.send<LearnerState>(learnPath, {
        method: "POST",
        body,
      });
    await send({ type: "enroll", courseId });
    const [first, second] = demoCourse.sections[0].items;
    for (const block of first.blocks) {
      if (block.type !== "practice") continue;
      const question = demoCourse.questions.find(
        q => q.id === block.questionId,
      );
      if (question)
        await send({
          type: "practice",
          courseId,
          itemId: first.id,
          questionId: question.id,
          answer: question.correct,
        });
    }
    await send({ type: "complete", courseId, itemId: first.id });
    await send({
      type: "bookmark",
      courseId,
      itemId: second.id,
      blockId: second.blocks[2].id,
    });
  },
  async cleanup(_admin, state, log) {
    if (state.courseId)
      log("Removing the sample course requires database access.");
  },
  async cleanupDatabase(sql, state) {
    if (state.courseId)
      await sql(
        "DELETE FROM course_courses WHERE id = $1 AND revision = 1 AND draft->>'title' = $2",
        [state.courseId, demoCourse.title],
      );
  },
});
