import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";
import { expect, it } from "vitest";

import type { SanctionType } from "@/lib/moderation/warnings";

import { core_users } from "@/database/users";
import { core_moderation_sanctions } from "@/database/warnings";
import { createTestCache } from "@/tests/cache";
import { policyTopicRow, policyTopics } from "@/tests/content-policies";
import { createMemoryDb } from "@/tests/memory-db";

import { contentAdminAuthorGuard } from "./author-standing";

const ADMIN = 1;
const RECORD = { DRAFT: 2, OTHERS: 3, PUBLISHED: 1, UNKNOWN: 9 } as const;

/** What the guard answers for each action, in front of a route that says `204`. */
const answers = async (type: null | SanctionType) => {
  const { db } = createMemoryDb([
    [core_users, [{ id: ADMIN, roleId: 2 }]],
    [
      core_moderation_sanctions,
      type
        ? [
            {
              endsAt: null,
              id: 1,
              revokedAt: null,
              startsAt: new Date(0),
              type,
              userId: ADMIN,
            },
          ]
        : [],
    ],
    [
      policyTopics.table,
      [
        policyTopicRow(RECORD.PUBLISHED, 1, { author: ADMIN }),
        policyTopicRow(RECORD.DRAFT, 1, { author: ADMIN, status: "draft" }),
        policyTopicRow(RECORD.OTHERS, 1, { author: 7 }),
      ],
    ],
  ]);
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", {
      user: { id: ADMIN },
    } as unknown as Context["var"]["admin"]);
    c.set("cache", createTestCache());
    c.set("db", db as unknown as Context["var"]["db"]);
    await next();
  });
  app.post("/", contentAdminAuthorGuard(policyTopics, "create"), c =>
    c.body(null, 204),
  );
  for (const action of ["edit", "publish"] as const) {
    app.post(
      `/:id/${action}`,
      contentAdminAuthorGuard(policyTopics, action),
      c => c.body(null, 204),
    );
  }
  app.onError(error => {
    if (error instanceof HTTPException) return error.getResponse();
    throw error;
  });
  const ask = async (path: string) => {
    const response = await app.request(path, { method: "POST" });
    if (response.status === 204) return "ok";
    const { issues } = (await response.json()) as {
      issues: { code: string }[];
    };

    return `${response.status} ${issues[0]?.code}`;
  };
  const onRecords = async (action: "edit" | "publish") =>
    await Promise.all(
      Object.values(RECORD)
        .sort((a, b) => a - b)
        .map(async id => await ask(`/${id}/${action}`)),
    );

  return {
    create: await ask("/"),
    edit: await onRecords("edit"),
    publish: await onRecords("publish"),
  };
};

const RESTRICTED = "403 posting_restricted";
const APPROVAL = "403 approval_required";

// Per record: their own published one, their own draft, someone else's, none.
it.each<[null | SanctionType, Awaited<ReturnType<typeof answers>>]>([
  [
    null,
    {
      create: "ok",
      edit: ["ok", "ok", "ok", "ok"],
      publish: ["ok", "ok", "ok", "ok"],
    },
  ],
  [
    "posting_restriction",
    {
      create: RESTRICTED,
      edit: [RESTRICTED, RESTRICTED, "ok", "ok"],
      publish: [RESTRICTED, RESTRICTED, "ok", "ok"],
    },
  ],
  [
    "content_approval",
    {
      create: "ok",
      edit: [APPROVAL, "ok", "ok", "ok"],
      publish: [APPROVAL, APPROVAL, "ok", "ok"],
    },
  ],
])("in the AdminCP, staff with %s", async (type, expected) => {
  expect(await answers(type)).toEqual(expected);
});
