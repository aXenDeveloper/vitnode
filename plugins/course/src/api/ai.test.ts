import { expect, it, vi } from "vitest";

import { demoCourse } from "@/demo";

import { hintInput, courseHintAction, requestHint } from "./ai";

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

it.each([true, false])(
  "limits model authorization to one practice call (available %s)",
  async available => {
    const question = demoCourse.questions[2];
    const input = hintInput(question, ["48"], "pl");
    const resource = { type: "course.practice", id: question.id };
    const authorized = async (userId = 4, id = question.id) =>
      await courseHintAction.authorize?.({
        c,
        userId,
        input,
        resource: { ...resource, id },
      });
    const run = vi.fn(async () => {
      expect(await authorized()).toBe(true);
      expect(await authorized(5)).toBe(false);
      expect(await authorized(4, "another")).toBe(false);
      if (!available) throw new Error("quota");
      return { output: "What did you calculate?" };
    });
    const c = {
      get: (name: string) => (name === "user" ? { id: 4 } : { run }),
    } as unknown as Parameters<
      NonNullable<typeof courseHintAction.authorize>
    >[0]["c"];
    expect(await authorized()).toBe(false);
    const response = requestHint(c, question, ["48"], "pl");
    if (available)
      await expect(response).resolves.toBe("What did you calculate?");
    else await expect(response).rejects.toThrow("quota");
    expect(await authorized()).toBe(false);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ input, resource }),
    );
  },
);
