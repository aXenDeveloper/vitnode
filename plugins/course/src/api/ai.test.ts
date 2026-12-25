import { expect, it } from "vitest";

import { demoCourse } from "@/demo";

import { hintInput, courseHintAction } from "./ai";

it("passes only the practice prompt, locale and a bounded answer excerpt to the model", () => {
  const input = hintInput(demoCourse.questions[2], ["a".repeat(700)], "pl");
  const prompt = courseHintAction.buildPrompt(input, { instructions: null });
  expect(prompt).toMatchObject({
    prompt: JSON.stringify({
      question: demoCourse.questions[2].prompt,
      attempt: "a".repeat(500),
      locale: "pl",
    }),
  });
});
