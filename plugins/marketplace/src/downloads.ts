import { editionId } from "@vitnode/downloads/api/commerce-policy";
import { isPackage } from "@vitnode/downloads/api/policy";
import {
  editions,
  releases,
  resources,
} from "@vitnode/downloads/database/downloads";
import { maxUploadBytes } from "@vitnode/downloads/schemas";
import { and, eq, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { PublicationOptions } from "./api/products";

/**
 * Downloads adapter for moderator-reviewed ZIP/PDF files.
 * Existing editions must be non-free, published and owned by the seller's account.
 * @example
 * marketplaceApiPlugin({ downloads: marketplaceDownloads })
 */
export const marketplaceDownloads: NonNullable<
  PublicationOptions["downloads"]
> = {
  stage: async (c, file, listingId) => {
    if (file.size > maxUploadBytes || !(await isPackage(file)))
      throw new HTTPException(400);
    const stored = await c.get("storage").upload({
      file,
      folder: "marketplace",
      visibility: "private",
      keepFormat: true,
      maxBytes: maxUploadBytes,
      allowedMimeTypes: [
        "application/pdf",
        "application/zip",
        "application/x-zip-compressed",
      ],
      userId: null,
      metadata: { listingId },
    });
    return stored.id;
  },
  publish: async (tx, listing, ownerId, source) => {
    let target: number;
    if (source) {
      const [edition] = await tx
        .select({ id: editions.id })
        .from(editions)
        .innerJoin(resources, eq(resources.id, editions.resourceId))
        .where(
          and(
            eq(editions.id, editionId(source)),
            eq(resources.createdBy, ownerId),
            eq(resources.published, true),
            eq(editions.free, false),
          ),
        )
        .for("share");
      if (!edition) throw new HTTPException(409);
      target = edition.id;
    } else {
      if (!listing.fileId) throw new HTTPException(409);
      const [resource] = await tx
        .insert(resources)
        .values({
          name: listing.name,
          description: listing.description,
          published: true,
          createdBy: ownerId,
        })
        .returning();
      if (!resource) throw new HTTPException(409);
      const [edition] = await tx
        .insert(editions)
        .values({ resourceId: resource.id, name: "Standard", free: false })
        .returning();
      if (!edition) throw new HTTPException(409);
      target = edition.id;
    }
    if (listing.fileId) {
      if (!listing.version) throw new HTTPException(409);
      const [release] = await tx
        .insert(releases)
        .values({
          editionId: target,
          fileId: listing.fileId,
          version: listing.version,
          changelog: listing.changelog ?? "",
        })
        .onConflictDoNothing()
        .returning();
      if (!release) throw new HTTPException(409);
    } else {
      const [release] = await tx
        .select({ id: releases.id })
        .from(releases)
        .where(
          and(eq(releases.editionId, target), isNull(releases.withdrawnAt)),
        )
        .limit(1)
        .for("share");
      if (!release) throw new HTTPException(409);
    }
    return "downloads:edition:" + String(target);
  },
};
