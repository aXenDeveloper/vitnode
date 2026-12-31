import { describe, expect, it } from "vitest";

import {
  collectSignals,
  comparableRegistration,
  reviewKey,
} from "./related-accounts";

describe("related accounts", () => {
  it.each(["127.0.0.1", "::1", "::ffff:7f00:1", "unknown", null])(
    "ignores fallback %s",
    value => {
      expect(comparableRegistration(value)).toBe(false);
    },
  );

  it("combines independent signals without treating a network as a browser", () => {
    const at = new Date(500);
    const links = collectSignals(
      [
        { id: 2, at },
        { id: 2, at: new Date(900) },
      ],
      [
        { id: 2, at },
        { id: 3, at },
      ],
      new Date(700),
    );
    expect(links.get(2)).toEqual({
      browsers: 2,
      last: 900,
      registration: true,
    });
    expect(links.get(3)).toEqual({
      browsers: 0,
      last: 700,
      registration: true,
    });
  });

  it("dismisses a pair in both directions until evidence changes", () => {
    const evidence = { browsers: 1, registration: false, last: 1 };
    const key = reviewKey(1, 2, evidence);
    expect(reviewKey(2, 1, evidence)).toBe(key);
    expect(reviewKey(1, 2, { ...evidence, last: 2 })).not.toBe(key);
  });
});
