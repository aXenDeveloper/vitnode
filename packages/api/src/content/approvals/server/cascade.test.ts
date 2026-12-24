import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { describe, expect, it } from "vitest";

import type { AnyContentModel } from "@/content/server/model";

import { createContentContainerService } from "@/content/containers/server/service";
import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { deleteContentRecord } from "@/content/server/remove";
import { core_content_revisions } from "@/database/content";
import { core_content_containers } from "@/database/content-containers";
import { core_content_submissions } from "@/database/content-submissions";
import { testPolicyBoardContainers } from "@/tests/content-fixtures";
import {
  BOARD,
  POLICY_LIVE,
  POLICY_PLUGIN_ID,
  policyBoardRows,
  policyReplies,
  policyReplyRow,
  policyTopicRow,
  policyTopics,
} from "@/tests/content-policies";
import { createMemoryDb } from "@/tests/memory-db";

const shelfContentType = defineContentType({
  id: "test.cascade-shelf",
  tableName: "test_cascade_shelves",
  fields: { title: field.text({ required: true }) },
  admin: { titleField: "title" },
});
const bookContentType = defineContentType({
  id: "test.cascade-book",
  tableName: "test_cascade_books",
  fields: {
    title: field.text({ required: true }),
    shelf: field.relation({
      target: () => shelfContentType,
      required: true,
      onDelete: "cascade",
    }),
  },
  admin: { titleField: "title" },
});
const noteContentType = defineContentType({
  id: "test.cascade-note",
  tableName: "test_cascade_notes",
  fields: {
    title: field.text({ required: true }),
    book: field.relation({
      target: () => bookContentType,
      nullable: true,
      onDelete: "cascade",
    }),
    shelf: field.relation({
      target: () => shelfContentType,
      nullable: true,
      onDelete: "set null",
    }),
  },
  admin: { titleField: "title" },
});

const shelves = createContentModel(shelfContentType);
const books = createContentModel(bookContentType, {
  references: { shelf: () => shelves.table.id },
});
const notes = createContentModel(noteContentType, {
  references: { book: () => books.table.id, shelf: () => shelves.table.id },
});

const submission = (id: number, contentTypeId: string, itemId: number) => ({
  contentTypeId,
  createdAt: POLICY_LIVE,
  decidedAt: null,
  id,
  itemId: String(itemId),
  kind: "create",
  pluginId: POLICY_PLUGIN_ID,
  status: "pending",
  values: {},
});

const harness = (
  models: AnyContentModel[],
  tables: [Table, readonly object[]][],
) => {
  const memory = createMemoryDb([
    [core_content_containers, policyBoardRows()],
    [core_content_revisions, []],
    ...tables,
  ]);
  const variables: Record<string, unknown> = {
    core: {
      contentModels: models.map(model => ({
        model,
        pluginId: POLICY_PLUGIN_ID,
      })),
    },
    db: memory.db,
    events: {
      emit: async () => await Promise.resolve({ failures: [] }),
    },
  };
  const c = { get: (key: string) => variables[key] } as unknown as Context;
  const statuses = () =>
    Object.fromEntries(
      memory
        .rows(core_content_submissions)
        .map(row => [row.id as number, row.status]),
    );

  return { c, statuses };
};

/** Topic 10 with a held reply, next to topic 20 with one in another board. */
const boards = () =>
  harness(
    [policyTopics, policyReplies],
    [
      [
        policyTopics.table,
        [policyTopicRow(10, BOARD.APPROVE), policyTopicRow(20, BOARD.LOCKED)],
      ],
      [policyReplies.table, [policyReplyRow(100, 10), policyReplyRow(200, 20)]],
      [
        core_content_submissions,
        [
          submission(1, policyTopics.definition.id, 10),
          submission(2, policyReplies.definition.id, 100),
          submission(3, policyReplies.definition.id, 200),
          // Shares its id with the topic, not its type.
          submission(4, policyReplies.definition.id, 10),
        ],
      ],
    ],
  );

describe("pending submissions of cascaded content", () => {
  it.each([
    [
      "a topic",
      async (c: Context) => {
        await deleteContentRecord(
          c,
          { model: policyTopics, pluginId: POLICY_PLUGIN_ID },
          10,
        );
      },
    ],
    [
      "the board it is filed in",
      async (c: Context) => {
        await createContentContainerService(c, {
          definition: testPolicyBoardContainers,
          pluginId: POLICY_PLUGIN_ID,
        }).delete(BOARD.APPROVE, { content: { action: "delete" } });
      },
    ],
  ])("cancels a held reply when %s is deleted", async (_label, remove) => {
    const { c, statuses } = boards();

    await remove(c);

    expect(statuses()).toEqual({
      1: "cancelled",
      2: "cancelled",
      3: "pending",
      4: "pending",
    });
  });

  it("moves held content to the queue of the board its content moved to", async () => {
    const held = {
      ...submission(1, policyTopics.definition.id, 10),
      containerDefinitionId: testPolicyBoardContainers.id,
      containerId: BOARD.APPROVE,
    };
    const memory = createMemoryDb([
      [core_content_containers, policyBoardRows()],
      [core_content_revisions, []],
      [policyTopics.table, [policyTopicRow(10, BOARD.APPROVE)]],
      [policyReplies.table, []],
      [
        core_content_submissions,
        [held, { ...held, id: 2, status: "rejected" }],
      ],
    ] as [Table, readonly object[]][]);
    const variables: Record<string, unknown> = {
      core: {
        contentModels: [{ model: policyTopics, pluginId: POLICY_PLUGIN_ID }],
      },
      db: memory.db,
      events: {
        emit: async () => await Promise.resolve({ failures: [] }),
      },
    };

    await createContentContainerService(
      { get: (key: string) => variables[key] } as unknown as Context,
      { definition: testPolicyBoardContainers, pluginId: POLICY_PLUGIN_ID },
    ).delete(BOARD.APPROVE, {
      content: { action: "move", targetId: BOARD.OPEN },
    });

    expect(
      memory.rows(core_content_submissions).map(row => row.containerId),
    ).toEqual([BOARD.OPEN, BOARD.APPROVE]);
  });

  it("keeps them pending when the delete is refused", async () => {
    const { c, statuses } = boards();

    await expect(
      policyTopics
        .editorialService?.(c, { pluginId: POLICY_PLUGIN_ID })
        .delete(10, {
          actor: { type: "system", userId: null },
          expectedVersion: 7,
        }),
    ).rejects.toThrow();

    expect(statuses()).toMatchObject({ 1: "pending", 2: "pending" });
  });

  it("follows cascades through several types, but not `set null`", async () => {
    const { c, statuses } = harness(
      [shelves, books, notes],
      [
        [shelves.table, [{ id: 1, title: "Shelf" }]],
        [books.table, [{ id: 2, shelf: 1, title: "Book" }]],
        [
          notes.table,
          [
            { book: 2, id: 3, shelf: null, title: "In the book" },
            { book: null, id: 4, shelf: 1, title: "On the shelf" },
          ],
        ],
        [
          core_content_submissions,
          [
            submission(1, bookContentType.id, 2),
            submission(2, noteContentType.id, 3),
            submission(3, noteContentType.id, 4),
          ],
        ],
      ],
    );

    await deleteContentRecord(
      c,
      { model: shelves, pluginId: POLICY_PLUGIN_ID },
      1,
    );

    expect(statuses()).toEqual({
      1: "cancelled",
      2: "cancelled",
      3: "pending",
    });
  });
});
