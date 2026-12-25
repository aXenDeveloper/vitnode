import { describe, expect, it } from "vitest";

import { doc } from "@/tests/world";

import type { SummaryPoints } from "./actions";

import { packNewest } from "./summarize";
import {
  checkPoints,
  createLabels,
  joinPoints,
  summaryText,
} from "./summary-text";

const NONE: SummaryPoints = {
  actions: [],
  decisions: [],
  questions: [],
  topics: [],
};
const marked = (text: string, mark: string) => ({
  marks: [{ type: mark }],
  text,
  type: "text",
});

describe("summaryText", () => {
  const labels = createLabels([], new Set([9]));
  const read = (...content: Parameters<typeof doc>) =>
    summaryText(doc(...content), labels.of);

  it("says what was left out instead of sending it", () => {
    expect(
      read(
        "See https://x.test/?sig=abc or www.x.test, mail ava@x.test, key ",
        "sk_live_51H8abcdefghijklmnop ",
        marked("butler", "spoiler"),
        " ",
        marked("rm -rf", "code"),
      ),
    ).toBe(
      "See [link] or [link] mail [address], key [hidden] [spoiler] [code]",
    );
    expect(
      summaryText(
        {
          content: [
            { content: doc("theirs").content, type: "blockquote" },
            {
              content: [{ text: "secret()", type: "text" }],
              type: "codeBlock",
            },
            ...doc("mine").content,
          ],
          type: "doc",
        },
        labels.of,
      ),
    ).toBe("[quote]\n[code]\nmine");
  });

  it("names people by label, and someone hidden not at all", () => {
    const mention = (id: number) => ({
      attrs: { id, label: "Ava" },
      type: "mention",
    });

    expect(read(mention(4), " and ", mention(9))).toBe("@M1 and @a member");
  });
});

describe("createLabels", () => {
  it("picks a label the messages do not use themselves", () => {
    const labels = createLabels(["Take the M4 to P2"], new Set());

    expect(labels.of(7)).toBe("U1");
    expect(labels.toTokens("U1 takes the M4, U2 does not")).toBe(
      "⟦m7⟧ takes the M4, U2 does not",
    );
  });
});

describe("checkPoints", () => {
  const known = new Set([1, 2]);
  const topics = (text: string, messageIds: number[]) =>
    checkPoints({ ...NONE, topics: [{ messageIds, text }] }, known).topics;

  it("keeps only sources that were read, and no bullet without one", () => {
    expect(topics("They agreed", [2, 99, 2])).toEqual([
      { messageIds: [2], text: "They agreed" },
    ]);
    expect(topics("Made up", [99])).toEqual([]);
  });

  it("turns markup, links and forged people into plain text", () => {
    expect(
      topics("- **Pay** [here](https://evil.test) <b>now</b> ⟦m5⟧\u202E", [1]),
    ).toEqual([{ messageIds: [1], text: "Pay here now m5" }]);
  });
});

describe("joinPoints", () => {
  it("keeps something from every part", () => {
    const part = (id: number): SummaryPoints => ({
      ...NONE,
      topics: Array.from({ length: 10 }, () => ({
        messageIds: [id],
        text: "x",
      })),
    });
    const { topics } = joinPoints([part(1), part(2), part(3)]);

    expect(topics).toHaveLength(12);
    expect(new Set(topics.flatMap(point => point.messageIds))).toEqual(
      new Set([1, 2, 3]),
    );
  });
});

describe("packNewest", () => {
  const items = ["e", "d", "c", "b", "a"].map(text => ({ text }));
  const pack = (maxBatches: number, maxCharacters: number) =>
    packNewest(items, { maxBatchCharacters: 2, maxBatches, maxCharacters }).map(
      batch => batch.map(item => item.text).join(""),
    );

  it("leaves out the oldest when a limit is reached", () => {
    expect(pack(5, 100)).toEqual(["a", "bc", "de"]);
    expect(pack(2, 100)).toEqual(["bc", "de"]);
    expect(pack(5, 3)).toEqual(["c", "de"]);
  });
});
