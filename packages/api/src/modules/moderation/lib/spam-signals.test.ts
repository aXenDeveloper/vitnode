import { describe, expect, it } from "vitest";

import { spamSignals } from "./spam-signals";

const sample = (ms: number, text: string) => ({
  createdAt: new Date(ms),
  values: { article: { content: [{ type: "text", text }] } },
});

describe("spam review", () => {
  it("finds rolling bursts in unsorted pending requests", () => {
    expect(
      spamSignals([sample(600000, "a"), sample(0, "b"), sample(100, "c")])
        .burst,
    ).toBe(true);
    expect(
      spamSignals([sample(600001, "a"), sample(0, "b"), sample(100, "c")])
        .burst,
    ).toBe(false);
  });

  it("compares separate submissions and returns no content", () => {
    const ad = "Fictional promotion https://shop.example/coffee";
    expect(spamSignals([sample(0, ad), sample(0, ad.toUpperCase())])).toEqual({
      burst: false,
      duplicate: true,
      links: true,
    });
    expect(spamSignals([sample(0, ad + " " + ad)]).links).toBe(false);
    expect(spamSignals([sample(0, "ok"), sample(1, "ok")]).duplicate).toBe(
      false,
    );
  });
});
