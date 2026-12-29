import { resolve } from "node:path";

import { loadDemoEnv, withDemoDatabase } from "./lib/database";

const root = resolve(import.meta.dirname, "../..");
const { POSTGRES_URL } = await loadDemoEnv(root);
if (!POSTGRES_URL || !process.argv.includes("--demo")) {
  throw new Error("Provide the demo POSTGRES_URL and pass --demo.");
}

await withDemoDatabase(root, POSTGRES_URL, async sql => {
  for (const [index, title] of [
    "Community town hall",
    "Plugin workshop",
    "Open source office hours",
  ].entries()) {
    await sql(
      `INSERT INTO calendar_events (title, place, detail, zone, starts, minutes)
       SELECT $1, 'Online', 'VitNode demo meetup', 'UTC',
         (current_date + $2::integer + time '16:00') AT TIME ZONE 'UTC', 60
       WHERE NOT EXISTS (
         SELECT 1 FROM calendar_events
         WHERE title = $1 AND detail = 'VitNode demo meetup' AND starts > now()
       )`,
      [title, 1 + index * 3],
    );
  }
});
