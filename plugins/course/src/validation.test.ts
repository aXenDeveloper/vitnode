import { describe, expect, it } from "vitest";

import { draftSchema } from "./contracts";
import { demoCourse } from "./demo";
import { validatePublication } from "./validation";

describe("Course publishing", () => {
  it("accepts the starter course and rich text without leaking an assessment into practice", () => {
    const draft = draftSchema.parse(demoCourse);
    draft.sections[0].items[0].blocks[0].text = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Hello" }] },
      ],
    });
    expect(validatePublication(draft)).toEqual([]);
  });
  it("keeps test questions out of practice and review even when the item comes later", () => {
    const draft = structuredClone(demoCourse);
    draft.reviewIds.push("t2");
    draft.sections[0].items[0].blocks[3].questionId = "t1";
    expect(validatePublication(draft)).toHaveLength(2);
  });
  it("prevents malformed identifiers, duplicate items and incomplete keys", () => {
    const draft = structuredClone(demoCourse);
    draft.questions[0].correct = ["Infinity"];
    draft.questions[1].correct = ["none"];
    draft.sections[0].items[0].id = "constructor";
    draft.sections[0].items[1].id = "constructor";
    expect(validatePublication(draft)).toHaveLength(3);
  });
  it("requires an access path and at least one required activity", () => {
    const draft = structuredClone(demoCourse);
    draft.visibility = "private";
    for (const item of draft.sections[0].items) item.required = false;
    expect(validatePublication(draft, "pl")).toHaveLength(2);
  });
});
