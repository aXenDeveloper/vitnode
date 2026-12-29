import type {
  AdminState,
  CourseDraft,
  LearnerAction,
  LearnerState,
} from "../../plugins/course/src/contracts";
import type { Category, Moderation } from "../../plugins/course/src/discovery";

import { demoCourse } from "../../plugins/course/src/demo";
import { mathCourse } from "../../plugins/course/src/demo-math";
import { api } from "./lib/client";
import { defineDemoModule } from "./types";

const adminPath = api("@vitnode/course", "/admin/state");
const discoveryPath = api("@vitnode/course", "/admin/discovery");
const learnPath = api("@vitnode/course", "/course/state");

// A 10 × 10 grid with 25 cells filled, for the first percentages lesson.
const quarterGrid =
  "iVBORw0KGgoAAAANSUhEUgAAAPAAAADwCAMAAAAJixmgAAAACVBMVEX////g6vIOdJCX3LExAAACkElEQVR4nO3UsXHDAAwEQdn9F+0GlJ654PyHGx0SfD7b6/f7ZW92Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqh2Lqj2bduOT3sqtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtXNBtW/bdnxPPY+fL/sP38E7eAfv4B28g3fwDt7BO3gH7+AdvIN38A7ewfcP3rbt9p56Hk85F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1Q7F1T7tm3Hpz2V2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rmg2rdtOz7tqdTOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdXOBdW+bdvxaU+ldi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6odi6o9m3bjk97KrVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVzQbVv23Z82lOpnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqnQuqfdu249OeSu1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO1cUO3bu/cHOZbDUSjNrBoAAAAASUVORK5CYII=";

const languageCourse: CourseDraft = {
  title: "English at the coffee shop",
  description:
    "Order a drink, choose a size and ask for a takeaway cup in English. Practise a short conversation at the counter.",
  level: "A1",
  locale: "en",
  minutes: 8,
  visibility: "public",
  access: "self",
  roleIds: [],
  sequential: false,
  ai: false,
  reviewIds: [],
  questions: [
    {
      id: "order",
      type: "single",
      skill: "Ordering a drink",
      prompt:
        "The barista asks “For here or to go?” You want to take your drink outside. What do you say?",
      options: ["For here, please.", "To go, please.", "A small one, please."],
      correct: ["To go, please."],
      tolerance: 0,
      unit: "",
      hints: ["Which answer describes leaving the café?"],
      explanation:
        "“To go” means you are taking your drink away. “For here” means you will stay.",
      mistakes: [],
    },
  ],
  sections: [
    {
      id: "cafe",
      title: "At the counter",
      items: [
        {
          id: "takeaway",
          type: "lesson",
          title: "For here or to go?",
          required: true,
          questions: [],
          pass: 70,
          seconds: 60,
          maxAttempts: 0,
          blocks: [
            {
              id: "phrases",
              type: "text",
              text: "Start with “Could I have …?” Add a size and a drink, then tell the barista whether you plan to stay.",
              steps: [],
              questionId: "",
              required: false,
              url: "",
            },
            {
              id: "conversation",
              type: "example",
              text: "Order a small latte to take away.",
              steps: [
                "You — Could I have a small latte, please?",
                "Barista — Of course! For here or to go?",
                "You — To go, please.",
              ],
              questionId: "",
              required: false,
              url: "",
            },
            {
              id: "check",
              type: "practice",
              text: "",
              steps: [],
              questionId: "order",
              required: true,
              url: "",
            },
          ],
        },
      ],
    },
  ],
};

const samples = [
  {
    draft: demoCourse,
    cover: "algebra",
    category: "Matematyka",
    reviews: [
      "Przykład z ceną po obniżce pomógł mi odróżnić rabat od kwoty do zapłaty.",
      "Przydałoby się jeszcze kilka zadań z ceną początkową.",
    ],
  },
  {
    draft: mathCourse,
    cover: "geometry",
    category: "Matematyka",
    reviews: ["Dopasowywanie ułamków jest świetnym sposobem na powtórkę."],
  },
  {
    draft: languageCourse,
    cover: "words",
    category: "Languages",
    reviews: [
      "I used the takeaway phrase on my next coffee run.",
      "The short dialogue makes it easy to practise both parts aloud.",
    ],
  },
];

interface CourseRun {
  /** Kept for cleanup of manifests from before the multi-course seed. */
  courseId?: number;
  created?: { id: number; title: string }[];
  categories?: Category[];
}

/** Seed only missing titles and keep a record of every object created by this run. */
export const courseDemo = defineDemoModule<CourseRun>({
  id: "course",
  description:
    "Three courses with a teaching team, learner progress, practice, a protected file and reviews",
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
    const permissions = new Set(check.data.permissions);
    const existing = new Set(check.data.courses.map(course => course.title));
    const find = (handle: string) =>
      members.find(person => person.handle === handle);
    const learners = [find("maya"), find("ines")];
    const teacher = find("tomasz");
    const categories =
      (
        await admin.send<Moderation>(discoveryPath, {
          method: "POST",
          body: { type: "categories" },
        })
      ).categories ?? [];
    const categoryFor = async (name: string) => {
      const matches = (row: Category) =>
        row.name.toLowerCase() === name.toLowerCase() && row.parentId === null;
      const known = categories.find(matches);
      if (known) return known.roleIds.length ? undefined : known.id;
      if (!permissions.has("all")) return;
      const result = await admin.send<Moderation>(discoveryPath, {
        method: "POST",
        body: {
          type: "category",
          category: { name, description: "", parentId: null, roleIds: [] },
        },
      });
      const created = result.categories?.find(matches);
      if (!created) throw new Error("Course category was not returned.");
      categories.push(created);
      (state.categories ??= []).push(created);
      await save();
      return created.id;
    };
    for (const { draft, cover, category, reviews } of samples) {
      if (existing.has(draft.title)) {
        log(`Course already exists, leaving unchanged: ${draft.title}`);
        continue;
      }
      const categoryId = await categoryFor(category);
      const result = await admin.send<AdminState>(adminPath, {
        method: "POST",
        body: {
          type: "save",
          revision: 0,
          publish: true,
          draft: { ...draft, cover, categoryId, reviewsMode: "open" },
        },
      });
      const courseId = result.course?.id;
      if (!courseId) throw new Error("The new course has no ID.");
      (state.created ??= []).push({ id: courseId, title: draft.title });
      await save();
      if (teacher && permissions.has("team")) {
        await admin.send(adminPath, {
          method: "POST",
          body: {
            type: "assignInstructor",
            courseId,
            userId: teacher.id,
            role: "teacher",
          },
        });
      }
      const [first, second] = draft.sections[0].items;
      if (draft === demoCourse) {
        const form = new FormData();
        form.set("courseId", String(courseId));
        form.set("version", "1");
        form.set("lessonId", first.id);
        form.set(
          "file",
          new Blob([Uint8Array.from(Buffer.from(quarterGrid, "base64"))], {
            type: "image/png",
          }),
          "25-procent.png",
        );
        await admin.send(api("@vitnode/course", "/admin/media/upload"), {
          method: "POST",
          form,
        });
      }
      for (const [index, body] of reviews.entries()) {
        const learner = learners[index];
        if (!learner) continue;
        const send = async (action: LearnerAction) =>
          await learner.client.send<LearnerState>(learnPath, {
            method: "POST",
            body: action,
          });
        await send({ type: "enroll", courseId });
        if (index === 0 && draft !== mathCourse) {
          for (const block of first.blocks) {
            if (block.type !== "practice") continue;
            const question = draft.questions.find(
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
          if (second)
            await send({
              type: "bookmark",
              courseId,
              itemId: second.id,
              blockId: second.blocks[2].id,
            });
        }
        await send({
          type: "rate",
          courseId,
          review: { rating: index === 0 ? 5 : 4, body },
        });
      }
    }
  },
  async cleanup(_admin, state, log) {
    if (state.courseId || state.created?.length || state.categories?.length)
      log("Removing seeded courses and categories requires database access.");
  },
  async cleanupDatabase(sql, state) {
    const legacy = state.courseId
      ? [{ id: state.courseId, title: demoCourse.title }]
      : [];
    for (const { id, title } of [...legacy, ...(state.created ?? [])]) {
      await sql(
        "DELETE FROM course_courses WHERE id = $1 AND revision = 1 AND draft->>'title' = $2",
        [id, title],
      );
    }
    for (const { id, name } of state.categories ?? []) {
      await sql(
        `DELETE FROM course_categories AS c WHERE c.id=$1 AND c.name=$2
        AND c.description='' AND c."parentId" IS NULL AND c."roleIds"='[]'::jsonb
        AND NOT EXISTS (SELECT 1 FROM course_categories WHERE "parentId"=c.id)
        AND NOT EXISTS (SELECT 1 FROM course_courses WHERE draft->>'categoryId'=c.id::text)
        AND NOT EXISTS (SELECT 1 FROM course_releases WHERE content->>'categoryId'=c.id::text)`,
        [id, name],
      );
    }
  },
});
