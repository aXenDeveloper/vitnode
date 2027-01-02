import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

import { defineFeature, flag, member, membersOf, ref, text } from "@/feature";

import type { FeatureScope, FeatureViewer } from "./context";

import {
  createRefusalOf,
  mayBeAmong,
  refusalOf,
  tableOf,
  isForPeople,
  visibleRows,
} from "./context";
import { resolveFeature } from "./define";
import { peopleSources, sourceKey } from "./people";
import { buildFeatureTables } from "./tables";

// Never connects: only the SQL it would run is read.
const db = drizzle({ client: postgres("postgres://localhost/none") });

const feature = resolveFeature(
  "town",
  defineFeature({
    tables: {
      answers: {
        columns: { on: ref("posts"), text: text() },
        create: "member",
        read: "everyone",
      },
      groups: {
        authorJoins: "members",
        columns: { name: text(), private: flag() },
        create: "member",
        read: "everyone",
        remove: "owner",
        update: "owner",
      },
      members: membersOf("groups", { ask: { private: true } }),
      posts: {
        columns: { group: ref("groups"), text: text() },
        create: "members",
        read: [
          "members",
          { by: "everyone", where: { group: { private: false } } },
        ],
        remove: ["owner", "parentOwner"],
      },
      tasks: {
        columns: { helper: member({ optional: true }), what: text() },
        create: "member",
        read: ["helper", "owner"],
        update: "helper",
      },
    },
    title: "Town",
  }),
);

/** Ada, in group 1 and not in group 2. */
const viewer = { id: 7, name: "Ada", staff: false };
const scopeOf = (who: FeatureViewer | null = viewer) =>
  ({
    belongs: new Map(
      peopleSources(feature).map(source => [
        sourceKey(source),
        [{ on: 1, userId: 7 }],
      ]),
    ),
    db,
    feature,
    pg: buildFeatureTables(feature),
    timeZone: "UTC",
    today: "2030-01-01",
    viewer: who,
  }) as unknown as FeatureScope;
const post = (group: number) => ({
  createdAt: "",
  group: { createdAt: "", id: group, name: "", private: true, userId: 3 },
  id: 1,
  text: "",
  userId: 7,
});

describe("a table that says who belongs", () => {
  it("lets its people add, and only where they belong", () => {
    const { create } = tableOf(scopeOf(), "posts").table;
    const refusal = (group: number, who?: FeatureViewer | null) =>
      createRefusalOf(scopeOf(who), "posts", {}, post(group))?.status;

    expect(mayBeAmong(scopeOf(), create)).toBe(true);
    expect(mayBeAmong(scopeOf(null), create)).toBe(false);
    expect(refusal(1)).toBeUndefined();
    expect(refusal(2)).toBe(403);
    expect(refusal(2, { ...viewer, staff: true })).toBeUndefined();
  });

  it("offers what the coach of any team may add to coaches only", () => {
    const club = resolveFeature(
      "club",
      defineFeature({
        tables: {
          matches: {
            columns: { team: ref("teams") },
            create: "coach",
            read: "everyone",
          },
          teams: { columns: { coach: member() }, read: "everyone" },
        },
        title: "Club",
      }),
    );
    const { create } = tableOf(
      { ...scopeOf(), feature: club, pg: buildFeatureTables(club) },
      "matches",
    ).table;
    const coachOf = (ids: number[]) =>
      mayBeAmong(
        {
          ...scopeOf(),
          belongs: new Map([["teams.coach", ids.map(id => ({ id }))]]),
        },
        create,
      );

    expect(coachOf([2])).toBe(true);
    expect(coachOf([])).toBe(false);
  });

  it("shows hidden rows to them, others only what is open to everybody", () => {
    const sqlOf = (who: FeatureViewer | null) => {
      const scope = scopeOf(who);
      const { pg } = tableOf(scope, "posts");

      return db
        .select()
        .from(pg)
        .where(visibleRows(scope, "posts", pg))
        .toSQL().sql;
    };

    expect(sqlOf(null)).toContain('"private" = ');
    expect(sqlOf(null)).toContain("where ((false) or ");
    expect(sqlOf(viewer)).toMatch(/"group" in \(\$\d\)/);
    expect(sqlOf({ ...viewer, staff: true })).not.toContain("where");
  });

  it("shows nothing below a post to its author once they left", () => {
    const sqlOf = (table: string) => {
      const scope = { ...scopeOf(), belongs: new Map() };
      const { pg } = tableOf(scope, table);

      return db
        .select()
        .from(pg)
        .where(visibleRows(scope, table, pg))
        .toSQL().sql;
    };

    expect(isForPeople(feature, "answers")).toBe(true);
    expect(isForPeople(feature, "groups")).toBe(false);
    expect(isForPeople(feature, "tasks")).toBe(false);
    expect(sqlOf("posts")).toContain('"app_town_posts"."userId" = ');
    expect(sqlOf("answers")).toContain('"app_town_answers"."userId" = ');
    expect(sqlOf("answers")).not.toContain('"posts_0"."userId" = ');
  });

  it("asks who is let in only where the parent says so, and lets them leave", () => {
    const { columns, remove, steps } = tableOf(scopeOf(), "members").table;
    const row = {
      createdAt: "",
      id: 4,
      on: { ...post(1).group },
      status: "approved",
      userId: 7,
    };

    expect(columns.status.decision).toMatchObject({
      by: "parentOwner",
      when: { on: { private: true } },
    });
    expect(steps[0].locked).not.toContain("remove");
    expect(refusalOf(scopeOf(), "members", remove, row)).toBeNull();
  });
});

describe("a member() column", () => {
  it("names who a rule is for", () => {
    const { update } = tableOf(scopeOf(), "tasks").table;
    const refusal = (helper: null | number) =>
      refusalOf(scopeOf(), "tasks", update, {
        createdAt: "",
        helper,
        id: 1,
        userId: 3,
        what: "",
      })?.status;

    expect(refusal(7)).toBeUndefined();
    expect(refusal(8)).toBe(403);
    expect(refusal(null)).toBe(403);
  });
});
