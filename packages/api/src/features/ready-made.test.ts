import { expect, it } from "vitest";

import {
  commentsOn,
  defineFeature,
  flag,
  ratingsOn,
  ref,
  text,
  votesOn,
} from "@/feature";

import { resolveFeature } from "./define";

it("makes tables of comments, ratings and votes", () => {
  const { tables } = resolveFeature(
    "recipes",
    defineFeature({
      tables: {
        recipes: {
          columns: { title: text() },
          create: "member",
          order: ["-createdAt", "-ratings"],
          read: "everyone",
        },
        comments: commentsOn("recipes", {
          labels: { create: "Tell the cook" },
          seed: [{ by: "Leo", on: 1, text: "Lovely!" }],
        }),
        ratings: ratingsOn("recipes", { seed: [{ on: 1, stars: 5 }] }),
        contests: {
          columns: { open: flag({ default: true }), title: text() },
          read: "everyone",
          winner: { of: "entries", when: { open: false } },
        },
        entries: {
          columns: {
            contest: ref("contests", { where: { open: true } }),
            recipe: ref("recipes", { own: true }),
          },
          create: "member",
          order: "-votes",
          read: "everyone",
        },
        tips: commentsOn("recipes", { photos: true }),
        votes: votesOn("entries", { per: "contest" }),
      },
      title: "Recipes",
    }),
  );

  expect(tables.get("comments")).toMatchObject({
    columns: { on: { table: "recipes" }, text: { multiline: true } },
    labels: { create: "Tell the cook", empty: "No comments yet" },
    remove: { by: "owner" },
    seed: [{ by: "Leo", on: 1, text: "Lovely!" }],
    update: { by: "owner" },
  });
  expect(tables.get("comments")?.columns).not.toHaveProperty("photo");
  expect(tables.get("tips")?.columns.photo).toMatchObject({
    kind: "image",
    optional: true,
  });
  expect(tables.get("ratings")?.columns.on).toMatchObject({
    oncePerUser: true,
    own: false,
  });
  expect(tables.get("votes")).toMatchObject({
    columns: { on: { oncePerUser: "contest", own: false } },
    update: { by: "staff" },
  });
});
