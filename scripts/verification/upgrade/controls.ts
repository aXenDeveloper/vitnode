import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";
import type { World } from "./fixture.ts";
import type { Site } from "./site.ts";
import type { Hosting } from "./site.ts";
import type { Snapshot, Visitors } from "./snapshot.ts";

import { VerificationError } from "../errors.ts";
import { cloneDatabase, copySite, startCopy } from "./site.ts";
import { compare, observe } from "./snapshot.ts";
import { visitorsAt } from "./visit.ts";

/** The stopped, upgraded site every control copies and then damages. */
export interface Original {
  app: string;
  database: string;
  facts: Snapshot;
  hosting: Hosting;
  visitors: Visitors;
  world: World;
}

interface Damage {
  app: string;
  sql: (statement: string) => Promise<string[][]>;
  world: World;
}

interface Control {
  /** Facts that have to differ. Others may, as damage spreads. */
  notices: string[];
  damage: (site: Damage) => Promise<unknown>;
}

/** Where the attachment is on disk, below the app. */
const attachmentPath = async ({ app, sql, world }: Damage): Promise<string> => {
  const [[key]] = await sql(
    `select key from core_files where id = ${String(world.attachment.id)}`,
  );

  return join(app, "storage/private", key);
};

/** Statements that must hit something, or the control proves nothing. */
const damaging =
  (statement: (world: World) => string): Control["damage"] =>
  async ({ sql, world }) => {
    const rows = await sql(`${statement(world)} returning 1`);
    if (rows.length === 0) throw new Error("The control damaged nothing.");
  };

export const DATA_CONTROLS: Record<string, Control> = {
  "missing-attachment": {
    damage: async site => rm(await attachmentPath(site)),
    notices: ["crew.attachment"],
  },
  "altered-membership": {
    damage: damaging(
      ({ users }) =>
        `delete from core_users_secondary_roles where "userId" = ${String(users.crew)}`,
    ),
    notices: ["crew.topic.crew", "crew.attachment", "rows.memberships"],
  },
  "altered-attachment": {
    damage: async site => {
      const path = await attachmentPath(site);
      const bytes = await readFile(path);
      bytes[bytes.length - 8] ^= 1;
      await writeFile(path, bytes);
    },
    notices: ["crew.attachment"],
  },
  "opened-forum": {
    damage: damaging(
      () => "delete from core_content_access_rules where action = 'view'",
    ),
    notices: ["guest.topic.crew", "guest.attachment", "member.page.topic.crew"],
  },
  "second-administrator": {
    damage: damaging(
      ({ users }) =>
        `insert into core_admin_permissions ("userId", unrestricted) values (${String(users.member)}, true)`,
    ),
    notices: ["member.session", "rows.administrators"],
  },
  "lost-reply": {
    damage: damaging(
      ({ replies }) =>
        `delete from forum_comments where id = ${String(replies.at(-1))}`,
    ),
    notices: ["guest.replies", "guest.page.topic.open"],
  },
  "published-draft": {
    damage: damaging(
      ({ draft }) =>
        // Both rows: a translation alone stays hidden behind its article.
        `with shown as (update blog_posts_translations set status = 'published', "publishedAt" = now() where "itemId" = ${String(draft.id)})
         update blog_posts set status = 'published', "publishedAt" = now() where id = ${String(draft.id)}`,
    ),
    notices: ["guest.draft", "guest.page.draft", "panel.draft"],
  },
  "lost-translation": {
    damage: damaging(
      ({ article }) =>
        `delete from blog_posts_translations where "itemId" = ${String(article.id)} and "languageId" = (select id from core_languages where code = 'pl')`,
    ),
    notices: ["guest.article.pl", "guest.page.article.pl", "panel.article"],
  },
  // What an upgrade did before the CLI added this step to the migration.
  "lost-upload-right": {
    damage: damaging(
      () => `update core_roles set "allowUploadFiles" = false where "default"`,
    ),
    notices: ["member.session"],
  },
  "lost-settings": {
    damage: damaging(() => "delete from core_site_settings where true"),
    notices: ["guest.site", "guest.page.home", "panel.settings"],
  },
};

/**
 * Damages a disposable copy and expects the comparison to say so. The same
 * comparison passed on the original moments ago, so the damage is the only
 * thing it can be about.
 */
export const runDataControl = async (
  session: Session,
  { app, database, facts, hosting, visitors, world }: Original,
  id: string,
  signal: AbortSignal,
): Promise<void> => {
  const { damage, notices } = DATA_CONTROLS[id];
  const name = `control_${id.replaceAll("-", "_")}`;
  await cloneDatabase(hosting, database, name);
  const copy = await copySite(session, { app, name });
  await damage({
    app: copy,
    sql: async statement => hosting.database.query(statement, name),
    world,
  });
  const site: Site = await startCopy(session, hosting, {
    app: copy,
    database: name,
    signal,
  });
  const differences = compare(
    facts,
    await observe({
      database: hosting.database,
      name,
      visitors: visitorsAt(visitors, site.origin),
      world,
    }),
  ).map(({ path }) => path);
  await site.process.stop();
  const missed = notices.filter(path => !differences.includes(path));
  if (missed.length > 0) {
    throw new VerificationError(
      "control-not-detected",
      `The comparison did not notice ${id}.`,
      [
        `expected ${missed.join(", ")}`,
        `noticed ${differences.join(", ") || "nothing"}`,
      ],
    );
  }
  session.check(
    `control.${id}`,
    `facts that noticed: ${String(differences.length)}, with ${notices.join(", ")}`,
  );
};

/** Expects `task` to refuse what it is given, with one of our own reasons. */
export const expectRefusal = async (
  session: Session,
  id: string,
  task: () => Promise<unknown>,
): Promise<void> => {
  try {
    await task();
  } catch (error) {
    if (
      !(error instanceof VerificationError) ||
      error.reason !== "upgrade-mismatch"
    ) {
      throw error;
    }
    session.check(`control.${id}`, `noticed: ${error.message}`);

    return;
  }
  throw new VerificationError("control-not-detected", `Nothing noticed ${id}.`);
};
