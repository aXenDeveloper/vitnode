import type { AutoTranslateSource } from "@vitnode/api/content/auto-translate";
import type { RichTextDocument } from "@vitnode/api/content/rich-text";

import { describe, expect, it } from "vitest";

import { doc } from "@/tests/world";

import { planTranslation, rebuildTranslation } from "./translate-body";

const OPTIONS = { force: false, ignored: [], targetLocale: "en" };
const GERMAN = "Können wir das Treffen bitte auf Donnerstag verschieben?";
const code = {
  content: [{ text: "npm run build", type: "text" }],
  type: "codeBlock",
};
const mention = { attrs: { id: 7, label: "Ava" }, type: "mention" };
const link = {
  marks: [{ attrs: { href: "https://x.test/?token=abc" }, type: "link" }],
  text: "Hier ist der Plan",
  type: "text",
};

const planned = (body: RichTextDocument): AutoTranslateSource => {
  const plan = planTranslation(body, OPTIONS);
  if (plan.isSkipped) throw new Error("Nothing to translate");

  return plan.source;
};

/** What the model is sent. */
const sentText = (body: RichTextDocument) =>
  JSON.stringify(planned(body).blocks);

describe("planTranslation", () => {
  it("sends neither names, link targets nor code", () => {
    const body: RichTextDocument = {
      content: [
        ...doc(`${GERMAN} `, mention, " ", link, " siehe https://x.test/geheim")
          .content,
        code,
      ],
      type: "doc",
    };
    const sent = sentText(body);

    expect(sent).toContain("Donnerstag");
    expect(sent).toContain("Hier ist der Plan");
    expect(sent).not.toMatch(/Ava|x\.test|token|geheim|npm/u);
  });

  it("leaves quotes out: they may be someone else's words", () => {
    const quote = {
      content: doc("Das hat jemand anderes geschrieben.").content,
      type: "blockquote",
    };

    expect(
      sentText({ content: [quote, ...doc(GERMAN).content], type: "doc" }),
    ).not.toContain("jemand");
    expect(
      planTranslation({ content: [quote], type: "doc" }, OPTIONS).isSkipped,
    ).toBe(true);
  });

  it.each([
    ["only a mention", doc(mention), true],
    [
      "the target language",
      doc("We should move the meeting to Friday, what do you think?"),
      true,
    ],
    // They could not be told from ours.
    ["typed placeholders", doc(`${GERMAN} ⟦1⟧`), true],
    ["a word on its own", doc("Donnerstag"), false],
  ])("skips %s; by hand: %s", (_, body, evenByHand) => {
    expect(planTranslation(body, OPTIONS).isSkipped).toBe(true);
    expect(planTranslation(body, { ...OPTIONS, force: true }).isSkipped).toBe(
      evenByHand,
    );
  });

  it("skips a language the reader ignores until they ask by hand", () => {
    const options = { ...OPTIONS, ignored: ["de-AT"] };

    expect(planTranslation(doc(GERMAN), options)).toEqual({
      isSkipped: true,
      sourceLocale: "de",
    });
    expect(
      planTranslation(doc(GERMAN), { ...options, force: true }).isSkipped,
    ).toBe(false);
  });
});

describe("rebuildTranslation", () => {
  const body = doc(
    "Können wir das ",
    { marks: [{ type: "bold" }], text: "Treffen", type: "text" },
    " mit ",
    mention,
    " auf Donnerstag verschieben? Siehe https://x.test/plan",
  );
  const source = planned(body);
  const segments = source.blocks.flatMap(block => block.segments);
  const answer = (change: (text: string) => string = text => text) =>
    segments.map(({ id, text }) => ({ id, text: change(text) }));

  it("changes the words and nothing around them", () => {
    const rebuilt = rebuildTranslation(
      body,
      source,
      answer(text => text.replace("Treffen", "meeting")),
    );

    expect(rebuilt).toEqual(
      doc(
        "Können wir das ",
        { marks: [{ type: "bold" }], text: "meeting", type: "text" },
        " mit ",
        mention,
        " auf Donnerstag verschieben? Siehe https://x.test/plan",
      ),
    );
  });

  it("drops characters that reorder or hide text", () => {
    const rebuilt = rebuildTranslation(
      body,
      source,
      answer(text => text.replace("Treffen", "\u202Emeet\u0007ing")),
    );

    expect(JSON.stringify(rebuilt)).toContain('"meeting"');
  });

  it.each([
    ["a missing segment", answer().slice(1)],
    ["a made-up segment", [...answer(), { id: "s99", text: "Hi" }]],
    ["a repeated segment", [...answer(), answer()[0]]],
    ["a lost placeholder", answer(text => text.replaceAll(/⟦\d+⟧/gu, ""))],
    ["a made-up placeholder", answer(text => `${text}⟦99⟧`)],
    [
      "a repeated placeholder",
      answer(text => text.replaceAll(/⟦\d+⟧/gu, "$&$&")),
    ],
    ["a link", answer(text => `${text} https://evil.test`)],
    ["a bare link", answer(text => `${text} www.evil.test`)],
    ["an essay", answer(text => text + "x".repeat(1000))],
  ])("rejects an answer with %s", (_, segmentsOfAnswer) => {
    expect(rebuildTranslation(body, source, segmentsOfAnswer)).toBeNull();
  });
});
