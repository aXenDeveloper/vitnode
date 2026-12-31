import { describe, expect, it } from "vitest";

import { blockSchemas } from "./index";
describe("community widget contracts", () => {
  it("exposes the seven community widgets under distinct names", () => {
    const ids = blockSchemas.blocks.map(block => block.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        "online",
        "recent-members",
        "staff-online",
        "community-stats",
        "role-legend",
        "recent-activity",
        "recently-viewed",
      ]),
    );
  });
});
