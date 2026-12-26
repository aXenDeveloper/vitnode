import { describe, expect, it, vi } from "vitest";

import type { Listing } from "./offers";

import { type Db, sellerAccess } from "./common";
import { resolveSource } from "./products";
import { listingInput, sellerInput } from "./seller-policy";

const sellerDb = (status: string, role: string | null) => {
  const rows = [[{ ownerId: 1, status }], role ? [{ role }] : []];
  return {
    select: () => ({
      from: () => ({
        where: () => {
          const result = rows.shift();
          return result?.[0] && "ownerId" in result[0]
            ? { for: () => result }
            : result;
        },
      }),
    }),
  } as unknown as Db;
};

describe("seller boundaries", () => {
  it("rejects a removed member and prevents edits for suspended sellers", async () => {
    await expect(
      sellerAccess(sellerDb("verified", null), 2, 7, "read"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      sellerAccess(sellerDb("suspended", null), 1, 7, "edit"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      sellerAccess(sellerDb("pending", "editor"), 2, 7, "edit"),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("keeps editorial, settlement, and team administration rights separate", async () => {
    await expect(
      sellerAccess(sellerDb("verified", "editor"), 2, 7, "edit"),
    ).resolves.toMatchObject({ ownerId: 1 });
    await expect(
      sellerAccess(sellerDb("verified", "editor"), 2, 7, "finance"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      sellerAccess(sellerDb("verified", "finance"), 2, 7, "finance"),
    ).resolves.toMatchObject({ ownerId: 1 });
    await expect(
      sellerAccess(sellerDb("verified", "finance"), 2, 7, "edit"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      sellerAccess(sellerDb("verified", "finance"), 2, 7, "owner"),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("prevents sellers from assigning ownership, approval and protected product sources", () => {
    const profile = { name: "Guide", description: "" };
    const input = {
      ...profile,
      sellerId: 7,
      amount: 0,
      days: 10,
      category: "Document",
    };
    expect(
      sellerInput.safeParse({ ...profile, ownerId: 42, status: "verified" })
        .success,
    ).toBe(false);
    expect(
      listingInput.safeParse({ ...input, status: "approved" }).success,
    ).toBe(false);
    expect(
      listingInput.safeParse({ ...input, source: "core:role:6" }).success,
    ).toBe(false);
    expect(listingInput.safeParse({ ...input, id: 4 }).success).toBe(false);
  });
});

describe("publication source ownership", () => {
  const db = {} as Db;
  const listing = { sellerId: 7, source: null, fileId: null } as Listing;
  it("requires a host authorization for each custom source and prevents remapping", async () => {
    const source = "courses:access:5";
    const allowSource = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    await expect(
      resolveSource(db, listing, 1, source, {}),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      resolveSource(db, listing, 1, source, { allowSource }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      resolveSource(db, listing, 1, source, { allowSource }),
    ).resolves.toBe(source);
    expect(allowSource).toHaveBeenCalledWith(db, {
      sellerId: 7,
      ownerId: 1,
      source,
    });
    await expect(
      resolveSource(db, { ...listing, source }, 1, "courses:access:6", {
        allowSource,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(allowSource).toHaveBeenCalledTimes(2);
  });
  it("cannot bypass Downloads authorization through a custom source or a staged package", async () => {
    const allowSource = vi.fn().mockResolvedValue(true);
    await expect(
      resolveSource(db, listing, 1, "downloads:edition:12", { allowSource }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      resolveSource(db, { ...listing, fileId: 42 }, 1, "core:role:1", {
        allowSource,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(allowSource).not.toHaveBeenCalled();
  });
});
