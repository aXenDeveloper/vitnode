import { describe, expect, it } from "vitest";

import { TrialFindings, TrialSkipped } from "./findings";

const answer = (status: number, body: unknown = {}) => ({
  body,
  request: "POST /api/x",
  status,
});

describe("TrialFindings", () => {
  it("names the request, who sent it and both statuses", () => {
    const findings = new TrialFindings();

    expect(
      findings.expect(answer(200, { message: "Done." }), [403, 404], "a guest"),
    ).toBe(false);
    expect(findings.expect(answer(403), [403], "a guest")).toBe(true);
    expect(findings.problems).toEqual([
      "POST /api/x as a guest: expected 403 or 404, got 200 (Done)",
    ]);
  });

  it.each([
    [429, {}, "the rate limit is used up"],
    [403, { code: "SITE_READ_ONLY" }, "the site is read-only"],
  ])("takes %i %j for no answer", (status, body, reason) => {
    const findings = new TrialFindings();

    expect(() =>
      findings.expect(answer(status, body), [201], "a member"),
    ).toThrow(reason);
    expect(findings.problems).toEqual([]);
  });

  it("goes on after a part that can't be tried or breaks", async () => {
    const findings = new TrialFindings();

    expect(
      await findings.part("forum", async () =>
        Promise.reject(new TrialSkipped("there is no forum yet")),
      ),
    ).toEqual({ label: "forum", text: "not tried: there is no forum yet" });
    expect(
      await findings.part("blog", async () =>
        Promise.reject(new Error("boom")),
      ),
    ).toBeNull();
    expect(findings.problems).toEqual(["blog could not be tried: boom"]);
  });
});
