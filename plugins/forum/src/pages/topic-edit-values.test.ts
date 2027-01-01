import { emptyRichTextDocument } from "@vitnode/core/content";
import { describe, expect, it } from "vitest";

import { topicEditValues } from "./topic-edit-values";

const summary = {
  id: "summary",
  label: "Summary",
  type: "text",
  required: true,
};
const steps = {
  id: "steps",
  label: "Steps",
  type: "paragraph",
  required: false,
};
const bug = { id: "bug", name: "Bug", description: "", fields: [steps] };
const config = JSON.stringify({ fields: [summary], templates: [bug] });
const legacy = JSON.stringify([summary]);
const shared = JSON.stringify({ summary: "Help" });
const stored = JSON.stringify({
  _template: "bug",
  summary: "Help",
  steps: "Old",
});
const proposed = JSON.stringify({
  _template: "bug",
  summary: "Help",
  steps: "New",
});
const form = {
  title: "Fixed typo",
  body: emptyRichTextDocument(),
  tags: [],
  prefix: 2,
  topicAnswers: stored,
};

describe("topic edit payload", () => {
  it.each([1, null])(
    "sends a prefix change to %s independently of tags",
    prefix => {
      expect(
        topicEditValues(
          { ...form, prefix },
          { config, storedAnswers: stored, initialAnswers: stored },
        ),
      ).toEqual({ title: form.title, body: form.body, tags: [], prefix });
    },
  );

  it.each([
    ["first template added", shared, config],
    [
      "selected template replaced",
      stored,
      JSON.stringify({
        fields: [summary],
        templates: [{ ...bug, id: "idea" }],
      }),
    ],
    ["last template retired", stored, legacy],
    [
      "optional field retired",
      stored,
      JSON.stringify({
        fields: [summary],
        templates: [{ ...bug, fields: [] }],
      }),
    ],
    ["required field added", "", legacy],
  ])("omits untouched answers on a title edit: %s", (_, answers, changed) => {
    const patch = topicEditValues(
      { ...form, topicAnswers: answers },
      {
        config: changed,
        initialAnswers: answers,
        storedAnswers: answers || null,
      },
    );
    expect(patch).toMatchObject({ title: form.title });
    expect(patch).not.toHaveProperty("topicAnswers");
  });

  it("carries pending answers into a replacement proposal", () => {
    expect(
      topicEditValues(
        { ...form, topicAnswers: proposed },
        { config, initialAnswers: proposed, storedAnswers: stored },
      ),
    ).toMatchObject({ topicAnswers: proposed });
  });

  it("does not undo a pending clear", () => {
    expect(
      topicEditValues(
        { ...form, topicAnswers: "" },
        { config: null, initialAnswers: "", storedAnswers: stored },
      ),
    ).toMatchObject({ topicAnswers: null });
  });

  it("does not silently strip retired fields from a pending proposal", () => {
    expect(
      topicEditValues(
        { ...form, topicAnswers: proposed },
        { config: legacy, initialAnswers: proposed, storedAnswers: stored },
      ),
    ).toBe("stale");
  });

  it("normalizes deliberate changes and validates required fields", () => {
    const state = { config, initialAnswers: stored, storedAnswers: stored };
    const edited = JSON.stringify({
      summary: " Help ",
      steps: "New",
      _template: "bug",
    });
    expect(
      topicEditValues({ ...form, topicAnswers: edited }, state),
    ).toMatchObject({ topicAnswers: proposed });
    expect(topicEditValues({ ...form, topicAnswers: shared }, state)).toBe(
      "invalid",
    );
  });
});
