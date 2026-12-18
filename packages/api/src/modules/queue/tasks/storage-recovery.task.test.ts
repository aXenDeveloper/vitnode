import { describe, expect, it, vi } from "vitest";

import { core_files } from "@/database/files";
import { createMemoryDb } from "@/tests/memory-db";

import {
  type StorageWork,
  storageRecoveryTask as task,
} from "./storage-recovery.task";

const work: StorageWork = {
  action: "move",
  id: 12,
  key: "files/x.png",
  variants: ["files/x-sm.png"],
};
const setup = (id: number, visibility: "private" | "public") => {
  const { db } = createMemoryDb([
    [core_files, [{ id, key: work.key, visibility }]],
  ]);
  const adapter = {
    delete: vi.fn(),
    private: { delete: vi.fn(), upload: vi.fn() },
  };
  const state = { db, core: { storage: { adapter }, contentModels: [] } };
  const c = {
    get: (key: keyof typeof state) => state[key],
  } as unknown as Parameters<typeof task.handler>[0];
  return { adapter, c };
};

describe("storage recovery", () => {
  it("only removes public copies when the original transfer committed", async () => {
    const { adapter, c } = setup(12, "private");
    adapter.delete.mockRejectedValueOnce(
      Object.assign(new Error("gone"), { code: "ENOENT" }),
    );
    await task.handler(c, work);
    expect(adapter.delete.mock.calls.flat()).toEqual([
      work.key,
      ...work.variants,
    ]);
    expect(adapter.private.upload).not.toHaveBeenCalled();
    expect(adapter.private.delete).not.toHaveBeenCalled();
  });

  it("leaves a replacement upload alone even when its key was reused", async () => {
    const { adapter, c } = setup(13, "public");
    await expect(
      task.handler(c, { ...work, action: "delete-public" }),
    ).rejects.toThrow("reused");
    expect(adapter.delete).not.toHaveBeenCalled();
  });

  it("rechecks family membership before resuming the copy", async () => {
    const { adapter, c } = setup(12, "public");
    await task.handler(c, { ...work, familyId: "removed" });
    expect(adapter.private.upload).not.toHaveBeenCalled();
    expect(adapter.delete).not.toHaveBeenCalled();
  });
});
