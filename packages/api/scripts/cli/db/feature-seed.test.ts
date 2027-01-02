import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

import { appendFeatureSeeds } from "./feature-seed";

let root: string;
const migrationsFolder = () => join(root, "migrations");
const sqlOf = (folder: string) =>
  readFileSync(join(migrationsFolder(), folder, "migration.sql"), "utf8");
const migration = (folder: string, table: string) => {
  mkdirSync(join(migrationsFolder(), folder), { recursive: true });
  writeFileSync(
    join(migrationsFolder(), folder, "migration.sql"),
    `CREATE TABLE "${table}" (\n\t"id" serial\n);\n`,
  );
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vitnode-seed-"));
  migration("1_old", "app_ideas_ideas");
  migration("2_new", "app_ideas_votes");
});

afterEach(async () => {
  await rm(root, { force: true, recursive: true });
});

it("ends only the new migration that creates the table with its rows", async () => {
  mkdirSync(join(root, "src", "generated"), { recursive: true });
  writeFileSync(
    join(root, "src", "generated", "features-seed.gen.json"),
    JSON.stringify({
      app_ideas_ideas: "INSERT ideas;",
      app_ideas_votes: "INSERT votes;",
    }),
  );

  await appendFeatureSeeds({
    folders: ["2_new"],
    migrationsFolder: migrationsFolder(),
    root,
  });

  expect(sqlOf("1_old")).not.toContain("INSERT");
  expect(sqlOf("2_new")).toMatch(
    /\);\n--> statement-breakpoint\nINSERT votes;\n$/,
  );
  expect(sqlOf("2_new")).not.toContain("INSERT ideas");
});

it("does nothing in an app without features", async () => {
  await appendFeatureSeeds({
    folders: ["2_new"],
    migrationsFolder: migrationsFolder(),
    root,
  });

  expect(sqlOf("2_new")).not.toContain("INSERT");
});
