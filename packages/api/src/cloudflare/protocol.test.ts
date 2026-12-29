import { join } from "node:path";
import { expect, it } from "vitest";

import { reachedSpecifiers, SRC_ROOT } from "@/tests/import-graph";

import {
  parseVitNodeHubCommand,
  VITNODE_HUB_MAX_BATCH,
  VITNODE_HUB_MAX_FRAME_BYTES,
} from "./protocol";

it("keeps hub validation off the HTTP startup path", () => {
  for (const file of ["edge.ts", "hub.ts"]) {
    const entry = join(SRC_ROOT, "cloudflare", file);
    expect(
      reachedSpecifiers(entry, SRC_ROOT, { dynamic: false }),
    ).not.toContain("zod");
  }
});

it("still validates the hub boundary before accepting commands", () => {
  expect(VITNODE_HUB_MAX_FRAME_BYTES).toBe(4 * 1024 * 1024);
  const message = { data: "ok", userId: 1 };
  const batch = { id: "events", messages: [message], type: "sendToUsers" };
  expect(parseVitNodeHubCommand(batch)).toEqual(batch);
  expect(() => parseVitNodeHubCommand({ ...batch, extra: true })).toThrow();
  expect(() =>
    parseVitNodeHubCommand({
      ...batch,
      messages: Array.from(
        { length: VITNODE_HUB_MAX_BATCH + 1 },
        () => message,
      ),
    }),
  ).toThrow();
  const close = { type: "closeUsers", userIds: [1, 2] };
  expect(parseVitNodeHubCommand(close)).toEqual(close);
  expect(() =>
    parseVitNodeHubCommand({
      ...close,
      userIds: Array.from({ length: VITNODE_HUB_MAX_BATCH + 1 }, () => 1),
    }),
  ).toThrow();
  expect(() =>
    parseVitNodeHubCommand({ type: "host", name: "", payload: null }),
  ).toThrow();
});
