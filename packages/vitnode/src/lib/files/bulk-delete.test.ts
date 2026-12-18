import { expect, it } from "vitest";

import { runBulkFileDelete } from "./bulk-delete";

it("keeps live attachments out of the force pass and finishes the batch after failures", async () => {
  const ids = Array.from({ length: 12 }, (_, id) => id);
  const seen: number[] = [];
  let active = 0;
  let peak = 0;
  const result = await runBulkFileDelete(ids, async id => {
    seen.push(id);
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    if (id === 0) throw new Error("Offline");
    if (id === 1 || id === 2)
      return {
        error: { status: 409, inUse: { content: id === 1, revisions: 1 } },
      };
    return { data: true };
  });

  expect(seen).toEqual(ids);
  expect(peak).toBe(6);
  expect(result).toEqual({
    deleted: 9,
    blockedByContent: 1,
    heldByRevisions: [2],
    failed: 1,
  });
});
