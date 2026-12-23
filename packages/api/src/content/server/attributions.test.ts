import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import type { Archive } from "@/tests/content-provenance";

import { core_users } from "@/database/users";
import { ACCESS_PLUGIN_ID, USER } from "@/tests/content-access";
import {
  ARCHIVE_FILE,
  archiveNotes,
  archiveTopicContentType,
  archiveTopics,
  attributionsOf,
  createArchive,
  documentWith,
} from "@/tests/content-provenance";

import type { ContentHistoricalAttribution } from "./provenance-input";

import { CONTENT_SYSTEM_ACTOR } from "./actor";
import { contentHistoricalAttributionEffects } from "./attribution-effects";
import {
  bindContentAttachment,
  setContentHistoricalAttribution,
} from "./provenance";
import { resolveContentPublicRowPeople } from "./public-row-hydration";

const KASIA = { name: "Kasia", type: "guest" } as const;
const { attributions, fileBindings } = attributionsOf(archiveTopics);

let archive: Archive;
/** A signed-in member, who reads the board. */
let reader: Context;

beforeEach(async () => {
  archive = await createArchive();
  reader = archive.contextFor(USER.MEMBER);
});

const attribute = async (
  itemId: number | string,
  attribution: ContentHistoricalAttribution,
  contentTypeId = "test.archive-topic",
) =>
  await archive.transaction(
    async tx =>
      await setContentHistoricalAttribution(
        archive.c,
        tx,
        { contentTypeId, field: "author", itemId },
        attribution,
      ),
  );

const confirm = async (
  itemId: number | string,
  fileId: number,
  contentTypeId = "test.archive-topic",
) =>
  await archive.transaction(
    async tx =>
      await bindContentAttachment(
        archive.c,
        tx,
        { contentTypeId, field: "body", itemId },
        fileId,
      ),
  );

const read = async (id: number) =>
  await archiveTopics.publicService?.(reader).findById(id);

describe("public reads", () => {
  it("serve one mixed page in order, with the detail's own answer", async () => {
    const guest = await archive.addTopic();
    const account = await archive.addTopic({ author: USER.VIP });
    const sameName = await archive.addTopic();
    const deleted = await archive.addTopic();
    const anonymous = await archive.addTopic();
    const unknown = await archive.addTopic();
    const legacy = await archive.addTopic();
    const hidden = await archive.addTopic({ hiddenAt: new Date() });
    await attribute(guest, KASIA);
    await attribute(sameName, KASIA);
    await attribute(deleted, { type: "deleted" });
    await attribute(anonymous, { type: "anonymous" });
    await attribute(unknown, { type: "unknown" });
    await attribute(hidden, KASIA);

    const ids = [guest, account, sameName, deleted, anonymous, unknown, legacy];
    const page = await archiveTopics.publicService?.(reader).findMany({
      orderBy: { column: "publishedAt", order: "asc" },
      query: { first: "20" },
    });
    const rows = (page?.edges ?? []).toSorted((a, b) => a.id - b.id);

    expect(
      rows.map(row => [row.id, row.author?.id, row.authorAttribution]),
    ).toEqual([
      [guest, undefined, KASIA],
      [account, USER.VIP, null],
      [sameName, undefined, KASIA],
      [deleted, undefined, { type: "deleted" }],
      [anonymous, undefined, { type: "anonymous" }],
      [unknown, undefined, { type: "unknown" }],
      [legacy, undefined, null],
    ]);
    for (const [index, id] of ids.entries()) {
      const row = await read(id);
      expect(row).toEqual(rows[index]);
      expect(
        archiveTopicContentType.schemas.publicSelect.safeParse(row).error,
      ).toBeUndefined();
    }
  });

  it("don't take an unresolved account for a missing one", async () => {
    const id = await archive.addTopic();
    await attribute(id, KASIA);

    const rows = await resolveContentPublicRowPeople(
      reader,
      archiveTopicContentType,
      [
        // The account exists on the record, its profile just isn't served.
        { author: 999, id },
        { author: null, id },
        { author: null, id },
      ],
    );

    expect(rows.map(row => row.authorAttribution)).toEqual([
      null,
      KASIA,
      KASIA,
    ]);
  });

  it("trust the record over a stale row", async () => {
    const id = await archive.addTopic();
    await attribute(id, KASIA);
    await archive.db
      .update(archiveTopics.table)
      .set({ author: USER.VIP })
      .where(eq(archiveTopics.table.id, id));

    const [row] = await resolveContentPublicRowPeople(
      reader,
      archiveTopicContentType,
      [{ author: null, id }],
    );

    expect(row.authorAttribution).toBeNull();
  });
});

describe("a later write of the record", () => {
  const editorial = () => {
    const service = archiveTopics.editorialService?.(archive.c, {
      pluginId: ACCESS_PLUGIN_ID,
    });
    if (!service) throw new Error("Topics are editorial.");

    return service;
  };
  const edit = async (
    id: number,
    values: Parameters<ReturnType<typeof editorial>["update"]>[1],
    expectedVersion: number,
  ) =>
    await editorial().update(id, values, {
      actor: CONTENT_SYSTEM_ACTOR,
      expectedVersion,
    });

  it("keeps both through an edit of the text", async () => {
    const id = await archive.addTopic({ body: documentWith(ARCHIVE_FILE.PDF) });
    await attribute(id, KASIA);
    await confirm(id, ARCHIVE_FILE.PDF);

    await edit(
      id,
      {
        body: documentWith(ARCHIVE_FILE.IMAGE, ARCHIVE_FILE.PDF),
        title: "Edited",
      },
      1,
    );

    expect((await read(id))?.authorAttribution).toEqual(KASIA);
    expect(archive.rows(fileBindings)[0].revokedAt).toBeNull();
  });

  it("ends the attribution once an account is assigned, for good", async () => {
    const id = await archive.addTopic();
    await attribute(id, KASIA);

    await edit(id, { author: USER.VIP }, 1);
    expect(archive.rows(attributions)).toMatchObject([
      { name: null, state: "withdrawn" },
    ]);

    // What `onDelete: "set null"` does when the account is erased.
    await archive.db
      .update(archiveTopics.table)
      .set({ author: null })
      .where(eq(archiveTopics.table.id, id));
    await archive.db.delete(core_users).where(eq(core_users.id, USER.VIP));

    expect(await read(id)).toMatchObject({
      author: null,
      authorAttribution: null,
    });
    await expect(attribute(id, KASIA)).resolves.toMatchObject({
      status: "conflict",
    });
  });

  it("remembers an anonymized author through an account in between", async () => {
    const id = await archive.addTopic();
    await attribute(id, { type: "anonymous" });
    await edit(id, { author: USER.VIP }, 1);
    await edit(id, { author: null }, 2);

    await expect(attribute(id, KASIA)).resolves.toMatchObject({
      reason: "anonymized",
      status: "conflict",
    });
  });

  it("withdraws a confirmation with the last mention, whatever brings it back", async () => {
    const id = await archive.addTopic();
    const withFile = await edit(
      id,
      { body: documentWith(ARCHIVE_FILE.PDF, ARCHIVE_FILE.IMAGE) },
      1,
    );
    await confirm(id, ARCHIVE_FILE.PDF);
    await confirm(id, ARCHIVE_FILE.IMAGE);

    await edit(id, { body: documentWith(ARCHIVE_FILE.IMAGE) }, 2);
    const inForce = () =>
      archive
        .rows(fileBindings)
        .filter(row => row.revokedAt === null)
        .map(row => row.fileId);
    expect(inForce()).toEqual([ARCHIVE_FILE.IMAGE]);

    await editorial().restore(id, withFile?.revisionId ?? 0, {
      actor: CONTENT_SYSTEM_ACTOR,
      expectedVersion: 3,
    });
    expect(inForce()).toEqual([ARCHIVE_FILE.IMAGE]);
    await expect(confirm(id, ARCHIVE_FILE.PDF)).resolves.toMatchObject({
      status: "conflict",
    });
  });

  it("withdraws a confirmation when an older revision has no such file", async () => {
    const id = await archive.addTopic();
    const without = await edit(id, { body: documentWith() }, 1);
    await edit(id, { body: documentWith(ARCHIVE_FILE.PDF) }, 2);
    await confirm(id, ARCHIVE_FILE.PDF);

    await editorial().restore(id, without?.revisionId ?? 0, {
      actor: CONTENT_SYSTEM_ACTOR,
      expectedVersion: 3,
    });

    expect(archive.rows(fileBindings)[0].revokedAt).toBeInstanceOf(Date);
  });

  it("doesn't touch another record's metadata", async () => {
    const first = await archive.addTopic({
      body: documentWith(ARCHIVE_FILE.PDF),
    });
    const second = await archive.addTopic({
      body: documentWith(ARCHIVE_FILE.PDF),
    });
    for (const id of [first, second]) {
      await attribute(id, KASIA);
      await confirm(id, ARCHIVE_FILE.PDF);
    }

    await edit(first, { author: USER.VIP, body: null }, 1);

    expect(
      archive.rows(attributions).find(row => row.itemId === second),
    ).toMatchObject({ name: "Kasia" });
    expect(
      archive.rows(fileBindings).find(row => row.itemId === second),
    ).toMatchObject({ revokedAt: null });
  });

  it("is one transaction even without audit or revisions", async () => {
    const id = "42";
    await archive.db
      .insert(archiveNotes.table)
      .values({ body: documentWith(ARCHIVE_FILE.PDF), id });
    await attribute(id, KASIA, "test.archive-note");
    await confirm(id, ARCHIVE_FILE.PDF, "test.archive-note");
    const service = archiveNotes.service(archive.c);

    await expect(
      archive.transaction(async tx => {
        await service.update(id, { author: USER.VIP, body: null }, { tx });
        throw new Error("rolled back");
      }),
    ).rejects.toThrow("rolled back");
    const notes = attributionsOf(archiveNotes);
    expect(archive.rows(notes.attributions)[0].name).toBe("Kasia");
    expect(archive.rows(notes.fileBindings)[0].revokedAt).toBeNull();

    await service.update(id, { author: USER.VIP, body: null });
    expect(archive.rows(notes.attributions)[0].name).toBeNull();
    expect(archive.rows(notes.fileBindings)[0].revokedAt).toBeInstanceOf(Date);
  });
});

describe("contentHistoricalAttributionEffects", () => {
  it("announces the change without a name, and nothing before it is called", async () => {
    const id = await archive.addTopic();
    await attribute(id, KASIA);
    await attribute(id, { type: "anonymous" });
    expect(archive.emitted).toEqual([]);

    const { event } = await contentHistoricalAttributionEffects(archive.c, {
      contentTypeId: "test.archive-topic",
      field: "author",
      itemId: id,
    });

    expect(event?.failures).toEqual([]);
    expect(archive.emitted).toEqual([
      {
        name: "content.test.archive-topic.attribution_changed",
        payload: { contentId: id, field: "author" },
      },
    ]);
  });

  it("has nothing to announce for a deleted record", async () => {
    await expect(
      contentHistoricalAttributionEffects(archive.c, {
        contentTypeId: "test.archive-topic",
        field: "author",
        itemId: 999,
      }),
    ).resolves.toMatchObject({ event: null });
    expect(archive.emitted).toEqual([]);
  });
});
