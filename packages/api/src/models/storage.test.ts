import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";
import { describe, expect, it, vi } from "vitest";

import { onContentLiveFileDeleted } from "@/content/server/live/hooks";
import { core_content_file_refs } from "@/database/content";
import { core_files } from "@/database/files";
import { userAvatarUpdatedEvent, userCoverUpdatedEvent } from "@/events/users";

import { STORAGE_FILE_IN_USE, StorageModel } from "./storage";

const PNG_SIGNATURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

const makeCtx = (
  overrides: { admin?: unknown; storage?: unknown } = {},
): {
  ctx: Context;
  del: ReturnType<typeof vi.fn>;
  insertValues: ReturnType<typeof vi.fn>;
  upload: ReturnType<typeof vi.fn>;
} => {
  const upload = vi
    .fn()
    .mockImplementation(async ({ key }: { key: string }) =>
      Promise.resolve({ key, url: `https://cdn.test/${key}` }),
    );
  const del = vi.fn().mockResolvedValue(undefined);
  // `upload` returns the created `core_files` row, so the insert resolves to one:
  // the id is what a Content Engine file column is going to hold.
  // The argument is typed only so `insertValues.mock.calls[0][0]` is the recorded
  // row rather than `never`; the body has no use for it.
  const insertValues = vi.fn((_values: Record<string, unknown>) => ({
    returning: vi.fn().mockResolvedValue([{ id: 11 }]),
  }));
  const store: Record<string, unknown> = {
    admin: "admin" in overrides ? overrides.admin : null,
    core: {
      storage:
        "storage" in overrides
          ? overrides.storage
          : { adapter: { delete: del, getUrl: (k: string) => k, upload } },
    },
    db: { insert: vi.fn(() => ({ values: insertValues })) },
    plugin: { id: "@vitnode/core" },
    user: { id: 7 },
  };

  return {
    ctx: { get: (k: string) => store[k] } as unknown as Context,
    del,
    insertValues,
    upload,
  };
};

/**
 * A context whose delete transaction behaves like the real one.
 *
 * `row` is what the `core_files` delete returns - `undefined` for "no such file"
 * - and `referenceError` makes that statement fail the way Postgres does when a
 * live content row still points at the file. `pins` is how many retained
 * revisions hold it, which is the *other* way a delete is refused and the only
 * one `force` can get past.
 *
 * `transaction` propagates a throw the way Drizzle does, and records it: the
 * un-forced refusal relies on the rollback to put the pins back, so a test that
 * checks the file survived has to be able to check that too. The order the model
 * does things in is what these tests are about, so `deleteReturning` is the spy
 * that proves the database was asked *before* the blob was touched.
 */
const makeDeleteCtx = (
  row: undefined | { key: string },
  overrides: {
    files?: number[];
    holders?: { avatarId: null | number; coverId: null | number; id: number }[];
    pins?: number;
    referenceError?: unknown;
    storage?: unknown;
  } = {},
): {
  acknowledge: ReturnType<typeof vi.fn>;
  ctx: Context;
  del: ReturnType<typeof vi.fn>;
  deleteReturning: ReturnType<typeof vi.fn>;
  dispatch: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  holdersWhere: ReturnType<typeof vi.fn>;
  pinsReturning: ReturnType<typeof vi.fn>;
  rolledBack: () => boolean;
} => {
  const del = vi.fn().mockResolvedValue(undefined);
  const emit = vi.fn().mockResolvedValue({ failures: [], listeners: 0 });
  const holdersWhere = vi.fn().mockResolvedValue(overrides.holders ?? []);
  const deleteReturning =
    "referenceError" in overrides
      ? vi.fn().mockRejectedValue(overrides.referenceError)
      : vi.fn().mockResolvedValue(row ? [row] : []);
  const pinsReturning = vi.fn().mockResolvedValue(
    Array.from({ length: overrides.pins ?? 0 }, (_, index) => ({
      id: index + 1,
    })),
  );

  let rolledBack = false;
  const dispatch = vi.fn().mockResolvedValue({ id: 42 });
  const acknowledge = vi.fn();
  const tx = {
    delete: vi.fn((table: unknown) => ({
      where: vi.fn(() => ({
        returning:
          table === core_content_file_refs ? pinsReturning : deleteReturning,
      })),
    })),
    select: vi.fn(() => ({
      from: vi.fn(() => ({ where: holdersWhere })),
    })),
  };

  const store: Record<string, unknown> = {
    core: {
      storage:
        "storage" in overrides
          ? overrides.storage
          : {
              adapter: {
                delete: del,
                getUrl: (k: string) => k,
                upload: vi.fn(),
              },
            },
    },
    queue: { dispatch },
    db: {
      delete: () => ({ where: acknowledge }),
      select: () => ({
        from: (table: unknown) => ({
          where: () =>
            Object.assign([], {
              orderBy: () => ({
                limit: () =>
                  table === core_files
                    ? (overrides.files?.map(id => ({ id })) ?? [])
                    : [],
              }),
            }),
        }),
      }),
      transaction: async (body: (handle: typeof tx) => Promise<unknown>) => {
        try {
          return await body(tx);
        } catch (error) {
          rolledBack = true;
          throw error;
        }
      },
    },
    events: { emit },
  };

  return {
    ctx: { get: (k: string) => store[k] } as unknown as Context,
    del,
    deleteReturning,
    emit,
    holdersWhere,
    pinsReturning,
    rolledBack: () => rolledBack,
    dispatch,
    acknowledge,
  };
};

describe("StorageModel.upload", () => {
  it("uploads under {year}/{month}/{folder} with a generated file name", async () => {
    const { ctx, insertValues, upload } = makeCtx();
    const file = new File([PNG_SIGNATURE], "photo.png", { type: "image/png" });

    const result = await new StorageModel(ctx).upload({
      file,
      folder: "avatars",
    });

    expect(upload).toHaveBeenCalledTimes(1);
    const arg = upload.mock.calls[0][0];
    expect(arg.key).toMatch(/^\d{4}\/\d{2}\/avatars\/[0-9a-f-]{36}\.png$/);
    expect(arg.contentType).toBe("image/png");
    expect(Buffer.isBuffer(arg.body)).toBe(true);
    expect(result.url).toContain(arg.key);

    // records file metadata in core_files
    expect(insertValues).toHaveBeenCalledTimes(1);
    const row = insertValues.mock.calls[0][0];
    expect(row).toMatchObject({
      folder: "avatars",
      key: arg.key,
      mimeType: "image/png",
      name: "photo.png",
      pluginId: "@vitnode/core",
      userId: 7,
    });
    expect(typeof row.size).toBe("number");
  });

  it("keeps a confidential file from the AdminCP and from AI, whatever the metadata says", async () => {
    const store = {
      delete: vi.fn(),
      upload: async ({ key }: { key: string }) =>
        Promise.resolve({ key, url: "" }),
    };
    const { ctx, insertValues } = makeCtx({
      storage: { adapter: { ...store, private: store } },
    });
    const dispatch = vi.fn(async () => Promise.resolve({ deduplicated: true }));
    const settings = { altEnabled: true, enabled: true };
    const c = {
      get: (key: string) =>
        key === "queue"
          ? { dispatch }
          : key === "ai"
            ? {
                ledger: () => ({
                  loadSettings: async () => Promise.resolve(settings),
                }),
              }
            : ctx.get(key as never),
    } as unknown as Context;
    const file = new File([PNG_SIGNATURE], "a.png", { type: "image/png" });
    const upload = async (confidential: boolean) => {
      await new StorageModel(c).upload({
        confidential,
        file,
        folder: "chats",
        metadata: { confidential: false, source: "chats" },
        visibility: "private",
      });

      return insertValues.mock.lastCall?.[0];
    };

    expect(await upload(true)).toMatchObject({
      altPolicy: "disabled",
      metadata: { confidential: true, source: "chats" },
      visibility: "private",
    });
    expect(dispatch).not.toHaveBeenCalled();

    expect(await upload(false)).toMatchObject({ altPolicy: "automatic" });
    expect(dispatch).toHaveBeenCalled();
  });

  it("records the admin's user id when uploaded from an admin session", async () => {
    const { ctx, insertValues } = makeCtx({ admin: { user: { id: 42 } } });
    const file = new File([PNG_SIGNATURE], "a.png", { type: "image/png" });

    await new StorageModel(ctx).upload({ file, folder: "avatars" });

    // admin.user.id (42) wins over the regular session user (7)
    expect(insertValues.mock.calls[0][0].userId).toBe(42);
  });

  it("uses an explicit userId over the detected session user", async () => {
    const { ctx, insertValues } = makeCtx({ admin: { user: { id: 42 } } });
    const file = new File([PNG_SIGNATURE], "a.png", { type: "image/png" });

    // Admin uploading on behalf of user 123 - explicit owner wins over admin (42).
    await new StorageModel(ctx).upload({
      file,
      folder: "avatars",
      userId: 123,
    });

    expect(insertValues.mock.calls[0][0].userId).toBe(123);
  });

  it("throws when no storage provider is configured", async () => {
    const { ctx, upload } = makeCtx({ storage: undefined });
    const file = new File([PNG_SIGNATURE], "a.png", { type: "image/png" });

    await expect(
      new StorageModel(ctx).upload({ file, folder: "avatars" }),
    ).rejects.toThrow();
    expect(upload).not.toHaveBeenCalled();
  });

  it("rejects a file over maxBytes without uploading", async () => {
    const { ctx, upload } = makeCtx();
    const file = new File([new Uint8Array(11)], "big.png", {
      type: "image/png",
    });

    await expect(
      new StorageModel(ctx).upload({ file, folder: "avatars", maxBytes: 10 }),
    ).rejects.toThrow();
    expect(upload).not.toHaveBeenCalled();
  });

  it("rejects a disallowed mime type without uploading", async () => {
    const { ctx, upload } = makeCtx();
    const file = new File(["x"], "script.sh", { type: "application/x-sh" });

    await expect(
      new StorageModel(ctx).upload({
        file,
        folder: "avatars",
        allowedMimeTypes: ["image/png", "image/jpeg"],
      }),
    ).rejects.toThrow();
    expect(upload).not.toHaveBeenCalled();
  });

  it("uploads when the file passes size and type validation", async () => {
    const { ctx, upload } = makeCtx();
    const file = new File([PNG_SIGNATURE], "photo.png", { type: "image/png" });

    await new StorageModel(ctx).upload({
      file,
      folder: "avatars",
      maxBytes: 1024,
      allowedMimeTypes: ["image/png"],
    });

    expect(upload).toHaveBeenCalledTimes(1);
  });
});

describe("StorageModel.delete", () => {
  it("delegates to the adapter", async () => {
    const { ctx, del } = makeCtx();

    await new StorageModel(ctx).delete("2026/07/avatars/x.png");

    expect(del).toHaveBeenCalledWith("2026/07/avatars/x.png");
  });
});

describe("StorageModel.deleteAccountFiles", () => {
  it.each([false, true])(
    "releases only committed files, even after an interrupted batch (interrupted=%s)",
    async interrupted => {
      const { ctx, deleteReturning } = makeDeleteCtx(
        { key: "file" },
        { files: [1, 2, 3, 4, 5] },
      );
      deleteReturning
        .mockResolvedValueOnce([{ key: "a" }])
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new HTTPException(409))
        .mockResolvedValueOnce([{ key: "b" }]);
      if (interrupted)
        deleteReturning.mockRejectedValueOnce(new Error("interrupted"));
      const released: number[] = [];
      const unsubscribe = onContentLiveFileDeleted(({ fileId }) => {
        released.push(fileId);
      });
      try {
        const deletion = new StorageModel(ctx).deleteAccountFiles(7);
        if (interrupted) await expect(deletion).rejects.toThrow("interrupted");
        else await expect(deletion).resolves.toEqual({ deleted: 3, kept: 1 });
        expect(released).toEqual(interrupted ? [1, 4] : [1, 4, 5]);
      } finally {
        unsubscribe();
      }
    },
  );
});

describe("StorageModel.deleteFile", () => {
  it("rolls the deletion back if recovery cannot be made durable", async () => {
    const { ctx, del, dispatch, rolledBack } = makeDeleteCtx({ key: "file" });
    dispatch.mockRejectedValueOnce(new Error("queue down"));
    await expect(new StorageModel(ctx).deleteFile(1)).rejects.toThrow(
      "queue down",
    );
    expect(rolledBack()).toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it("deletes the database row first, then the storage object", async () => {
    const key = "2026/07/avatars/x.png";
    const { ctx, del, deleteReturning, dispatch, acknowledge } = makeDeleteCtx({
      key,
    });

    await new StorageModel(ctx).deleteFile(1);

    // The order is the contract: Postgres is what knows whether anything still
    // references the file, so the row goes first and the bytes follow only once
    // it is gone.
    expect(deleteReturning).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith(key);
    expect(dispatch).toHaveBeenCalledWith(
      expect.anything(),
      { action: "delete-public", id: 1, key, variants: [] },
      expect.objectContaining({ tx: expect.anything() }),
    );
    expect(dispatch.mock.invocationCallOrder[0]).toBeLessThan(
      del.mock.invocationCallOrder[0],
    );
    expect(acknowledge).toHaveBeenCalledOnce();
    expect(deleteReturning.mock.invocationCallOrder[0]).toBeLessThan(
      del.mock.invocationCallOrder[0],
    );
  });

  it("throws 404 when the file does not exist", async () => {
    const { ctx, del } = makeDeleteCtx(undefined);

    await expect(new StorageModel(ctx).deleteFile(999)).rejects.toThrow();
    expect(del).not.toHaveBeenCalled();
  });

  it("asks who holds the file as a profile image before the row goes", async () => {
    const { ctx, deleteReturning, holdersWhere } = makeDeleteCtx({
      key: "2026/09/avatars/x.webp",
    });

    await new StorageModel(ctx).deleteFile(1);

    expect(holdersWhere.mock.invocationCallOrder[0]).toBeLessThan(
      deleteReturning.mock.invocationCallOrder[0],
    );
  });

  it("releases every user whose avatar or cover the file was", async () => {
    const { ctx, del, emit } = makeDeleteCtx(
      { key: "2026/09/avatars/x.webp" },
      {
        holders: [
          { avatarId: 1, coverId: null, id: 7 },
          { avatarId: null, coverId: 1, id: 9 },
        ],
      },
    );

    await new StorageModel(ctx).deleteFile(1);

    expect(emit.mock.calls).toEqual([
      [userAvatarUpdatedEvent, { fileId: null, userId: 7 }],
      [userCoverUpdatedEvent, { fileId: null, userId: 9 }],
    ]);
    expect(del.mock.invocationCallOrder[0]).toBeLessThan(
      emit.mock.invocationCallOrder[0],
    );
  });

  it("releases nobody when the file is not a profile image", async () => {
    const { ctx, emit } = makeDeleteCtx({ key: "2026/09/content/x.webp" });

    await new StorageModel(ctx).deleteFile(1);

    expect(emit).not.toHaveBeenCalled();
  });

  it("releases nobody when the delete was refused", async () => {
    const { ctx, emit } = makeDeleteCtx(
      { key: "a/b.png" },
      { holders: [{ avatarId: 1, coverId: null, id: 7 }], pins: 2 },
    );

    await new StorageModel(ctx).deleteFile(1).catch(() => undefined);

    expect(emit).not.toHaveBeenCalled();
  });

  it("still removes the row when no storage adapter is configured", async () => {
    const { ctx, del, deleteReturning } = makeDeleteCtx(
      { key: "a/b.png" },
      { storage: undefined },
    );

    await new StorageModel(ctx).deleteFile(1);

    expect(del).not.toHaveBeenCalled();
    expect(deleteReturning).toHaveBeenCalledTimes(1);
  });

  it("deletes when scoped to the owning user", async () => {
    const { ctx, del } = makeDeleteCtx({ key: "a/b.png" });

    await new StorageModel(ctx).deleteFile(1, { ownerId: 7 });

    expect(del).toHaveBeenCalledWith("a/b.png");
  });

  it("throws 404 when the file is not owned by the user", async () => {
    // The scoped delete matches nothing, mirroring a row owned by someone else.
    const { ctx, del } = makeDeleteCtx(undefined);

    await expect(
      new StorageModel(ctx).deleteFile(1, { ownerId: 7 }),
    ).rejects.toThrow();
    expect(del).not.toHaveBeenCalled();
  });

  it("keeps the blob and answers 409 FILE_IN_USE when still referenced", async () => {
    const { ctx, del } = makeDeleteCtx(
      { key: "a/b.png" },
      {
        referenceError: Object.assign(new Error("still referenced"), {
          code: "23503",
        }),
      },
    );

    const error = await new StorageModel(ctx)
      .deleteFile(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(HTTPException);
    expect((error as HTTPException).status).toBe(409);
    await expect(
      (error as HTTPException).getResponse().json(),
    ).resolves.toEqual({
      code: STORAGE_FILE_IN_USE,
      content: true,
      id: 1,
      revisions: 0,
    });
    // The whole point: whoever is using this file still has a working file.
    expect(del).not.toHaveBeenCalled();
  });

  it("refuses a file only retained revisions hold, and says how many", async () => {
    // Nothing displays this file any more - the pins are all that is left, and
    // they are exactly what `force` exists to release. Refusing is still the
    // default: the number is what a client needs to say what forcing costs.
    const { ctx, del, rolledBack } = makeDeleteCtx(
      { key: "a/b.png" },
      { pins: 3 },
    );

    const error = await new StorageModel(ctx)
      .deleteFile(1)
      .catch((thrown: unknown) => thrown);

    expect((error as HTTPException).status).toBe(409);
    await expect(
      (error as HTTPException).getResponse().json(),
    ).resolves.toEqual({
      code: STORAGE_FILE_IN_USE,
      content: false,
      id: 1,
      revisions: 3,
    });
    // Rolled back, so the pins the refusal counted are still there.
    expect(rolledBack()).toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it("releases the revision pins and deletes the file when forced", async () => {
    const { ctx, del, pinsReturning, rolledBack } = makeDeleteCtx(
      { key: "a/b.png" },
      { pins: 3 },
    );

    await new StorageModel(ctx).deleteFile(1, { force: true });

    expect(pinsReturning).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith("a/b.png");
    expect(rolledBack()).toBe(false);
  });

  it("refuses a live content reference even when forced", async () => {
    // There is no version of "delete anyway" that leaves a published page
    // unbroken, so `force` gets past history and nothing else.
    const { ctx, del, rolledBack } = makeDeleteCtx(
      { key: "a/b.png" },
      {
        pins: 2,
        referenceError: Object.assign(new Error("still referenced"), {
          code: "23503",
        }),
      },
    );

    const error = await new StorageModel(ctx)
      .deleteFile(1, { force: true })
      .catch((thrown: unknown) => thrown);

    expect((error as HTTPException).status).toBe(409);
    await expect(
      (error as HTTPException).getResponse().json(),
    ).resolves.toEqual({
      code: STORAGE_FILE_IN_USE,
      content: true,
      id: 1,
      revisions: 2,
    });
    expect(rolledBack()).toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it("answers 409 for the Postgres 17 restrict_violation code too", async () => {
    // Postgres 17 reports `23001` where 16 reported `23503` for the same refused
    // delete, so both have to mean "still referenced".
    const { ctx, del } = makeDeleteCtx(
      { key: "a/b.png" },
      {
        referenceError: Object.assign(new Error("restrict"), { code: "23001" }),
      },
    );

    await expect(new StorageModel(ctx).deleteFile(1)).rejects.toMatchObject({
      status: 409,
    });
    expect(del).not.toHaveBeenCalled();
  });

  it("reads the code through a Drizzle wrapper's cause chain", async () => {
    const { ctx } = makeDeleteCtx(
      { key: "a/b.png" },
      {
        referenceError: new Error("Failed query", {
          cause: Object.assign(new Error("still referenced"), {
            code: "23503",
          }),
        }),
      },
    );

    await expect(new StorageModel(ctx).deleteFile(1)).rejects.toMatchObject({
      status: 409,
    });
  });

  it("rethrows a failure that is not a reference violation", async () => {
    const { ctx, del } = makeDeleteCtx(
      { key: "a/b.png" },
      { referenceError: new Error("connection reset") },
    );

    await expect(new StorageModel(ctx).deleteFile(1)).rejects.toThrow(
      "connection reset",
    );
    expect(del).not.toHaveBeenCalled();
  });

  it("keeps the row removed even when the storage delete fails", async () => {
    const failing = vi.fn().mockRejectedValue(new Error("gone"));
    const { ctx, deleteReturning, acknowledge } = makeDeleteCtx(
      { key: "a/b.png" },
      {
        storage: {
          adapter: {
            delete: failing,
            getUrl: (k: string) => k,
            upload: vi.fn(),
          },
        },
      },
    );

    await new StorageModel(ctx).deleteFile(1);

    expect(failing).toHaveBeenCalledWith("a/b.png");
    expect(acknowledge).not.toHaveBeenCalled();
    // The row is already gone, so an unreachable provider leaves an orphaned
    // object rather than a file record nobody can remove.
    expect(deleteReturning).toHaveBeenCalledTimes(1);
  });
});
