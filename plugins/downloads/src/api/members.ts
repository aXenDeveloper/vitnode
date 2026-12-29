import { core_files } from "@vitnode/api/database/files";
import { attachStoredFile } from "@vitnode/api/lib/file-download";
import { and, asc, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Ctx } from "./common";

import {
  activations,
  downloads,
  editions,
  grants,
  releases,
  resources,
} from "../database/downloads";
import { changed, member } from "./common";
import { issueGrant } from "./grants";
import { canActivate, canDownload } from "./policy";

export const claim = async (c: Ctx, editionId: number) => {
  const userId = member(c);
  const result = await c.get("db").transaction(async tx => {
    const [row] = await tx
      .select({ id: editions.id })
      .from(editions)
      .innerJoin(resources, eq(resources.id, editions.resourceId))
      .where(
        and(
          eq(editions.id, editionId),
          eq(editions.free, true),
          eq(resources.published, true),
        ),
      )
      .for("share");
    if (!row) throw new HTTPException(404);
    return issueGrant(tx, {
      userId,
      editionId,
      source: `free:${userId}:${editionId}`,
      activationLimit: 1,
      useDays: null,
      updateDays: null,
      downloadDays: null,
    });
  });
  if (result.modified) await changed(c, "grant.claimed", result.id);
  return { id: result.id };
};

export const activate = async (c: Ctx, grantId: number, label: string) => {
  const userId = member(c);
  const activationId = await c.get("db").transaction(async tx => {
    const [grant] = await tx
      .select()
      .from(grants)
      .where(and(eq(grants.id, grantId), eq(grants.userId, userId)))
      .for("update");
    if (!grant) throw new HTTPException(404);
    if (!canActivate(grant, new Date())) throw new HTTPException(409);
    const active = await tx
      .select()
      .from(activations)
      .where(
        and(
          eq(activations.grantId, grantId),
          isNull(activations.deactivatedAt),
        ),
      );
    const existing = active.find(item => item.label === label);
    if (existing) return existing.id;
    if (active.length >= grant.activationLimit) throw new HTTPException(409);
    const [row] = await tx
      .insert(activations)
      .values({ grantId, label })
      .returning();
    return row.id;
  });
  return changed(c, "activation.created", activationId);
};

export const deactivate = async (c: Ctx, activationId: number) => {
  const userId = member(c);
  const [row] = await c
    .get("db")
    .update(activations)
    .set({ deactivatedAt: new Date() })
    .from(grants)
    .where(
      and(
        eq(grants.id, activations.grantId),
        eq(grants.userId, userId),
        eq(activations.id, activationId),
        isNull(activations.deactivatedAt),
      ),
    )
    .returning({ id: activations.id });
  if (!row) throw new HTTPException(404);
  return changed(c, "activation.deactivated", row.id);
};

/** Log a successful stream issuance, not a promise that the browser saved every byte. */
export const download = async (c: Ctx, releaseId: number) => {
  const userId = member(c);
  if (
    c.req.method !== "GET" ||
    c.req.header("sec-fetch-site") === "cross-site" ||
    c.req.header("sec-purpose")?.includes("prefetch")
  )
    throw new HTTPException(403);
  const db = c.get("db");
  const [file] = await db
    .select({
      key: core_files.key,
      mimeType: core_files.mimeType,
      name: core_files.name,
      editionId: releases.editionId,
      publishedAt: releases.publishedAt,
    })
    .from(releases)
    .innerJoin(core_files, eq(core_files.id, releases.fileId))
    .where(
      and(
        eq(releases.id, releaseId),
        isNull(releases.withdrawnAt),
        eq(core_files.visibility, "private"),
      ),
    );
  if (!file) throw new HTTPException(404);

  const rights = await db
    .select()
    .from(grants)
    .where(
      and(
        eq(grants.userId, userId),
        eq(grants.editionId, file.editionId),
        isNull(grants.revokedAt),
      ),
    )
    .orderBy(asc(grants.id));
  const now = new Date();
  const license = rights.find(g => canDownload(g, file.publishedAt, now));
  if (!license) throw new HTTPException(404);

  // Start the storage read outside the transaction. Recheck both the grant
  // and the release under lock before handing a stream to the client.
  const response = await attachStoredFile(c, {
    ...file,
    visibility: "private",
  });
  if (!response) throw new HTTPException(404);
  try {
    await db.transaction(async tx => {
      const [release] = await tx
        .select({ id: releases.id })
        .from(releases)
        .where(and(eq(releases.id, releaseId), isNull(releases.withdrawnAt)))
        .for("share");
      const [current] = await tx
        .select()
        .from(grants)
        .where(and(eq(grants.id, license.id), eq(grants.userId, userId)))
        .for("update");
      if (
        !release ||
        !current ||
        !canDownload(current, file.publishedAt, new Date())
      )
        throw new HTTPException(404);
      await tx.insert(downloads).values({ grantId: license.id, releaseId });
    });
  } catch (error) {
    await response.body?.cancel().catch(() => undefined);
    c.header("Content-Disposition", undefined);
    c.header("Content-Length", undefined);
    c.header("Content-Type", undefined);
    throw error;
  }
  return response;
};
