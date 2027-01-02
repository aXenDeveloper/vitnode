import { drizzle } from "drizzle-orm/pg-proxy";
import { describe, expect, it } from "vitest";

import { choice, defineFeature, image, rating, ref, text } from "@/feature";

import type { FeatureScope, FeatureViewer } from "./context";
import type { AnyFeatureRow } from "./define";

import { createRefusalOf } from "./context";
import { resolveFeature } from "./define";
import { claimPictures, withPictures } from "./pictures";
import { listFeatureRows } from "./read";
import { isStartingPicture } from "./schema";
import { buildFeatureTables } from "./tables";
import { parseFeatureValues } from "./write";

const feature = resolveFeature(
  "bikes",
  defineFeature({
    pages: {
      sold: { table: "bikes", title: "Sold", where: { status: "sold" } },
    },
    tables: {
      bikes: {
        columns: {
          name: text(),
          photo: image(),
          side: image({ optional: true }),
          status: choice(["for sale", "sold"], { default: "for sale" }),
        },
        create: "member",
        order: ["-createdAt", "-reviews", "-offers"],
        read: "everyone",
      },
      messages: {
        columns: { body: text() },
        create: "everyone",
        read: "staff",
      },
      offers: {
        columns: { bike: ref("bikes") },
        create: "member",
        read: "owner",
      },
      reviews: {
        columns: { bike: ref("bikes"), stars: rating() },
        create: "member",
        read: "everyone",
      },
    },
    title: "Bikes",
  }),
);

const member = { id: 7, name: "Ada", staff: false };

/** A scope whose database answers `rows` to everything, and keeps what it was asked. */
const scopeOf = (viewer: FeatureViewer | null, rows: unknown[][] = []) => {
  const asked: { params: unknown[]; sql: string }[] = [];
  const db = drizzle(async (sql, params) => {
    asked.push({ params, sql });

    return Promise.resolve({ rows });
  });

  return {
    asked,
    scope: {
      db,
      feature,
      fileUrl: (key: string) => `https://cdn.test/${key}`,
      pg: buildFeatureTables(feature),
      timeZone: "UTC",
      today: "2030-01-01",
      viewer,
    } as unknown as FeatureScope,
  };
};

const bike = (values: object): AnyFeatureRow => ({
  createdAt: "",
  id: 1,
  name: "Red",
  status: "for sale",
  userId: 7,
  ...values,
});

describe("listFeatureRows", () => {
  const sqlOf = async (query: Record<string, string>) => {
    const { asked, scope } = scopeOf(null);
    await listFeatureRows(scope, "bikes", query);

    return asked[0];
  };

  it("keeps the rows of other pages off the main one, empty values included", async () => {
    expect(await sqlOf({ page: "main" })).toMatchObject({
      params: expect.arrayContaining(["sold"]),
      sql: expect.stringMatching(/not .*"status" is not distinct from \$1/),
    });
    expect((await sqlOf({ page: "sold" })).sql).toMatch(
      /where .*"status" is not distinct from \$1/,
    );
    expect((await sqlOf({})).sql).not.toContain("where");
    await expect(sqlOf({ page: "lost" })).rejects.toMatchObject({
      field: "page",
      status: 400,
    });
  });

  it("sorts by stars where there are some and by the number of rows elsewhere", async () => {
    expect((await sqlOf({ sort: "-reviews" })).sql).toMatch(
      /order by \(select avg\(.*\) desc nulls last, .*"id" desc/,
    );
    expect((await sqlOf({ sort: "-offers" })).sql).toMatch(
      /order by \(select count\(\*\) .* desc nulls last/,
    );
    await expect(sqlOf({ sort: "name; drop" })).rejects.toMatchObject({
      field: "sort",
      status: 400,
    });
  });
});

describe("pictures", () => {
  it("takes only the viewer’s own public picture from an editor", async () => {
    const { asked, scope } = scopeOf(member, [[12]]);

    await expect(
      claimPictures(scope, "bikes", { name: "Red", photo: 12 }),
    ).resolves.toEqual({ name: "Red", photo: "file:12" });
    expect(asked[0].params).toEqual(
      expect.arrayContaining([12, 7, "editor", "public", "image/png"]),
    );
  });

  it("refuses a file that is not", async () => {
    await expect(
      claimPictures(scopeOf(member).scope, "bikes", { photo: 12 }),
    ).rejects.toMatchObject({ field: "photo", status: 400 });
  });

  it("refuses an address, which could be anybody’s", () => {
    const table = feature.tables.get("bikes");
    if (!table) throw new Error("No bikes.");

    for (const photo of ["https://evil.test/a.png", "file:12", "bicycle"]) {
      expect(() =>
        parseFeatureValues(
          table,
          { photo },
          { fields: ["photo"], partial: false, today: "2030-01-01" },
        ),
      ).toThrow("Photo: choose a picture.");
    }
  });

  it("shows the file’s address, also in the rows that come with a row", async () => {
    const { scope } = scopeOf(null, [[12, "a.webp"]]);
    const photo = "file:12";

    expect(
      await withPictures(scope, "bikes", [bike({ photo, side: "bicycle" })]),
    ).toMatchObject([{ photo: "https://cdn.test/a.webp", side: "bicycle" }]);
    expect(
      await withPictures(scope, "offers", [
        { bike: bike({ photo }), createdAt: "", id: 1, userId: 7 },
      ]),
    ).toMatchObject([{ bike: { photo: "https://cdn.test/a.webp" } }]);
  });

  it("shows nothing for a file that is gone or private", async () => {
    expect(
      await withPictures(scopeOf(null).scope, "bikes", [
        bike({ photo: "file:12", side: "file:13" }),
      ]),
    ).toMatchObject([{ photo: "", side: null }]);
  });

  it("starts with an icon, an emoji or a file of public/", () => {
    for (const value of ["bicycle", "paw-print", "🚲", "/bikes/red.webp"]) {
      expect(isStartingPicture(value)).toBe(true);
    }
    for (const value of [
      "https://x.test/a.png",
      "//x.test/a.png",
      "/../.env",
      "file:12",
      12,
    ]) {
      expect(isStartingPicture(value)).toBe(false);
    }
  });
});

describe("create: everyone", () => {
  it("lets guests add a row there and nowhere else", () => {
    const { scope } = scopeOf(null);

    expect(createRefusalOf(scope, "messages", {}, { body: "Hi" })).toBeNull();
    expect(createRefusalOf(scope, "bikes", {}, {})?.status).toBe(401);
  });
});
