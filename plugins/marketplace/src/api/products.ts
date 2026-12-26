import { z } from "@hono/zod-openapi";
import { core_files } from "@vitnode/api/database/files";
import { attachStoredFile } from "@vitnode/api/lib/file-download";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { listings, sellers } from "../database/sellers";
import { staffPermissions } from "../staff-permissions";
import { buildRoute } from "./builders";
import {
  type Ctx,
  type Db,
  body,
  member,
  sellerAccess,
  write,
  written,
} from "./common";
import {
  type Listing,
  archiveProduct,
  publishProduct,
  storeForWrite,
} from "./offers";
import {
  archiveInput,
  idString,
  listingInput,
  moderateInput,
  uploadInput,
} from "./seller-policy";

/** Explicitly opt into one or both kinds of fulfillment. */
export interface PublicationOptions {
  /** Supply marketplaceDownloads to accept verified, private ZIP/PDF releases. */
  downloads?: {
    stage: (c: Ctx, file: File, listingId: number) => Promise<number>;
    publish: (
      tx: Db,
      listing: Listing,
      ownerId: number,
      source?: string,
    ) => Promise<string>;
  };
  /** Validate ownership and availability of custom sources against the host database. */
  allowSource?: (
    tx: Db,
    input: { sellerId: number; ownerId: number; source: string },
  ) => Promise<boolean>;
}

const selected = async (tx: Db, id: number, sellerId?: number) => {
  const [row] = await tx
    .select()
    .from(listings)
    .where(
      and(
        eq(listings.id, id),
        sellerId ? eq(listings.sellerId, sellerId) : undefined,
      ),
    )
    .for("update");
  if (!row) throw new HTTPException(404);
  return row;
};

const submit = async (
  c: Ctx,
  { id, revision, ...input }: z.infer<typeof listingInput>,
) => {
  const userId = member(c);
  return write(c, "listing.submitted", async tx => {
    const store = await storeForWrite(tx);
    await sellerAccess(tx, userId, input.sellerId, "edit");
    const currency = store.currency;
    if (id) {
      const listing = await selected(tx, id, input.sellerId);
      if (listing.revision !== revision) throw new HTTPException(409);
      await archiveProduct(tx, store, listing);
      await tx
        .update(listings)
        .set({
          ...input,
          currency,
          status: "pending",
          note: "",
          revision: listing.revision + 1,
        })
        .where(eq(listings.id, id));
      return id;
    }
    const [listing] = await tx
      .insert(listings)
      .values({ ...input, currency })
      .returning();
    if (!listing) throw new HTTPException(409);
    return listing.id;
  });
};

const archive = async (
  c: Ctx,
  { id, sellerId }: z.infer<typeof archiveInput>,
) => {
  const userId = member(c);
  return write(c, "listing.archived", async tx => {
    const store = await storeForWrite(tx);
    await sellerAccess(tx, userId, sellerId, "edit");
    const listing = await selected(tx, id, sellerId);
    if (listing.status === "archived") throw new HTTPException(409);
    await archiveProduct(tx, store, listing);
    await tx
      .update(listings)
      .set({ status: "archived", revision: listing.revision + 1 })
      .where(eq(listings.id, id));
    return id;
  });
};

const upload = async (
  c: Ctx,
  input: z.infer<typeof uploadInput>,
  { downloads }: PublicationOptions,
) => {
  const userId = member(c);
  if (!downloads) throw new HTTPException(409);
  const id = Number(input.id),
    sellerId = Number(input.sellerId);
  const db = c.get("db");
  // Authorize before touching storage. Validate again under lock after the upload.
  await sellerAccess(db, userId, sellerId, "edit");
  const [listing] = await db
    .select()
    .from(listings)
    .where(and(eq(listings.id, id), eq(listings.sellerId, sellerId)));
  if (!listing) throw new HTTPException(404);
  if (listing.source && !listing.source.startsWith("downloads:edition:"))
    throw new HTTPException(409);
  const fileId = await downloads.stage(c, input.file, id);
  const cleanup = async (target: number) =>
    c
      .get("storage")
      .deleteFile(target)
      .catch(() => undefined);
  try {
    const result = await write(c, "listing.uploaded", async tx => {
      const store = await storeForWrite(tx);
      await sellerAccess(tx, userId, sellerId, "edit");
      const current = await selected(tx, id, sellerId);
      if (current.revision !== listing.revision) throw new HTTPException(409);
      await archiveProduct(tx, store, current);
      await tx
        .update(listings)
        .set({
          fileId,
          fileName: input.file.name,
          version: input.version,
          changelog: input.changelog,
          status: "pending",
          note: "",
          revision: current.revision + 1,
        })
        .where(eq(listings.id, id));
      return id;
    });
    if (listing.fileId && listing.fileId !== fileId)
      await cleanup(listing.fileId);
    return result;
  } catch (error) {
    // A committed pending upload or approved release has a foreign key to the file.
    await cleanup(fileId);
    throw error;
  }
};

export const productRoutes = (options: PublicationOptions) =>
  [
    buildRoute({
      route: {
        method: "post",
        path: "/listing",
        request: { body: body(listingInput) },
        responses: written,
      },
      handler: async c => c.json(await submit(c, c.req.valid("json")), 200),
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/archive",
        request: { body: body(archiveInput) },
        responses: written,
      },
      handler: async c => c.json(await archive(c, c.req.valid("json")), 200),
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/upload",
        request: {
          body: {
            required: true,
            content: { "multipart/form-data": { schema: uploadInput } },
          },
        },
        responses: written,
      },
      handler: async c =>
        c.json(await upload(c, c.req.valid("form"), options), 200),
    }),
  ] as const;

/** A publisher cannot supply a source. Moderators can only select a source its owner controls. */
export const resolveSource = async (
  tx: Db,
  listing: Listing,
  ownerId: number,
  choice: string | undefined,
  options: PublicationOptions,
) => {
  if (choice && listing.source && choice !== listing.source)
    throw new HTTPException(409);
  const source = listing.source ?? choice;
  if (listing.fileId || source?.startsWith("downloads:")) {
    if (!options.downloads) throw new HTTPException(409);
    return options.downloads.publish(tx, listing, ownerId, source);
  }
  if (
    !source ||
    !(await options.allowSource?.(tx, {
      source,
      ownerId,
      sellerId: listing.sellerId,
    }))
  )
    throw new HTTPException(409);
  return source;
};

const moderate = async (
  c: Ctx,
  { id, revision, status, note, source }: z.infer<typeof moderateInput>,
  options: PublicationOptions,
) =>
  write(c, "listing." + status, async tx => {
    const store = await storeForWrite(tx);
    const listing = await selected(tx, id);
    if (listing.revision !== revision) throw new HTTPException(409);
    const decision = { status, note, revision: revision + 1 };
    if (status !== "approved") {
      await archiveProduct(tx, store, listing);
      await tx.update(listings).set(decision).where(eq(listings.id, id));
      return id;
    }
    if (listing.status !== "pending") throw new HTTPException(409);
    const [seller] = await tx
      .select()
      .from(sellers)
      .where(eq(sellers.id, listing.sellerId))
      .for("share");
    if (!seller?.ownerId || seller.status !== "verified")
      throw new HTTPException(409);
    const approved = await resolveSource(
      tx,
      listing,
      seller.ownerId,
      source,
      options,
    );
    const productId = await publishProduct(tx, store, listing, approved);
    await tx
      .update(listings)
      .set({
        ...decision,
        productId,
        source: approved,
        fileId: null,
        fileName: null,
        version: null,
        changelog: null,
      })
      .where(eq(listings.id, id));
    return id;
  });

const adminStaffPermission = staffPermissions.admin.marketplace.canManage;
export const reviewRoutes = (options: PublicationOptions) =>
  [
    buildRoute({
      adminStaffPermission,
      route: {
        method: "post",
        path: "/moderate",
        request: { body: body(moderateInput) },
        responses: written,
      },
      handler: async c =>
        c.json(await moderate(c, c.req.valid("json"), options), 200),
    }),
    buildRoute({
      adminStaffPermission,
      route: {
        method: "get",
        path: "/review/{id}/{revision}",
        request: { params: z.object({ id: idString, revision: idString }) },
        responses: {
          200: {
            content: {
              "application/octet-stream": {
                schema: z
                  .string()
                  .openapi({ type: "string", format: "binary" }),
              },
            },
            description: "Private file awaiting staff review",
          },
        },
      },
      handler: async c => {
        if (c.req.header("sec-fetch-site") === "cross-site" || !c.get("admin"))
          throw new HTTPException(403);
        const { id, revision } = c.req.valid("param");
        const [file] = await c
          .get("db")
          .select({
            key: core_files.key,
            mimeType: core_files.mimeType,
            name: core_files.name,
          })
          .from(listings)
          .innerJoin(core_files, eq(core_files.id, listings.fileId))
          .where(
            and(
              eq(listings.id, Number(id)),
              eq(listings.revision, Number(revision)),
              eq(core_files.visibility, "private"),
            ),
          );
        if (!file) throw new HTTPException(404);
        const response = await attachStoredFile(c, {
          ...file,
          visibility: "private",
        });
        if (!response) throw new HTTPException(404);
        return response;
      },
    }),
  ] as const;
