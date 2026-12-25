import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";
import type { Hosting } from "./site.ts";

import { editFile } from "../sites/customer-app.ts";
import { PROFILE } from "./customer.ts";
import { DATABASE } from "./site.ts";

/** The plugin of the plugin guide, with the table of its database lesson. */
export const EXTENSION = "site-notes";
export const NOTE = "Descale the coffee machine on Fridays.";

const root = (project: string): string => join(project, "plugins", EXTENSION);

const table = (
  columns = "",
): string => `import { camelCase } from "drizzle-orm/pg-core";

export const site_notes = camelCase.table.withRLS("site_notes", t => ({
  id: t.serial().primaryKey(),
  title: t.varchar({ length: 200 }).notNull(),
  ownerId: t.integer().notNull(),
  createdAt: t.timestamp().notNull().defaultNow(),
${columns}}));
`;

const writeTable = async (project: string, columns?: string): Promise<void> =>
  writeFile(join(root(project), "src/database/notes.ts"), table(columns));

export const buildPlugins = async (
  session: Session,
  project: string,
  log: string,
  signal: AbortSignal,
): Promise<void> => {
  // The migration generator reads the compiled plugin.
  await session.run({
    args: ["run", "build:plugins"],
    command: PROFILE.packageManager,
    cwd: project,
    log,
    reason: "build-failed",
    signal,
  });
};

/**
 * What a customer's developer adds: a plugin of their own from the generator,
 * with one table and a route that reads it.
 */
export const addExtension = async (
  session: Session,
  /** Below the run's work folder, where the generator is started. */
  folder: string,
  project: string,
  signal: AbortSignal,
): Promise<void> => {
  await session.scaffold({
    args: ["--plugin", "--skip-install"],
    folder,
    name: EXTENSION,
    signal,
  });
  await mkdir(join(root(project), "src/database"), { recursive: true });
  await writeTable(project);
  await editFile(
    join(root(project), "src/api/modules/hello/routes/hello.route.ts"),
    [
      [
        'import { manifest } from "@/manifest.gen";\n',
        'import { site_notes } from "@/database/notes";\nimport { manifest } from "@/manifest.gen";\n',
      ],
      [
        "schema: z.object({ message: z.string() }),",
        `schema: z.object({
              message: z.string(),
              notes: z.array(
                z.object({
                  id: z.number(),
                  ownerId: z.number(),
                  title: z.string(),
                }),
              ),
            }),`,
      ],
      [
        "  handler: c => c.json({ message: `Hello from ${manifest.id}!` }),\n",
        `  handler: async c => {
    const notes = await c
      .get("db")
      .select({
        id: site_notes.id,
        ownerId: site_notes.ownerId,
        title: site_notes.title,
      })
      .from(site_notes);

    return c.json({ message: \`Hello from \${manifest.id}!\`, notes });
  },
`,
      ],
    ],
  );
  await session.install({ cwd: project, log: "install-extension", signal });
  await buildPlugins(session, project, "build-extension", signal);
};

/** A note that belongs to a member, written the way the lesson does. */
export const writeNote = async (
  { database }: Hosting,
  ownerId: number,
): Promise<number> => {
  const [[id]] = await database.query(
    `insert into site_notes (title, "ownerId")
       values ('${NOTE}', ${String(ownerId)}) returning id`,
    DATABASE,
  );

  return Number(id);
};

/** The next version of the plugin has one more column, with a default. */
export const extendTable = async (
  session: Session,
  project: string,
  signal: AbortSignal,
): Promise<void> => {
  await writeTable(
    project,
    "  pinned: t.boolean().notNull().default(false),\n",
  );
  await buildPlugins(session, project, "build-extended", signal);
};
