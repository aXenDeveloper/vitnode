import { expect, it } from "vitest";

import { core_users_sso } from "@/database/users";
import { createMemoryDb } from "@/tests/memory-db";

import { drizzleSsoConnectionStore } from "./sso-connection-store";

it("scopes mixed sync flags and field edits to the requested connections", async () => {
  const connection = (
    userId: number,
    providerId: string,
    syncOnSignIn = false,
  ) => ({ userId, providerId, syncOnSignIn });
  const rows = [
    connection(1, "a"),
    connection(1, "b", true),
    connection(1, "c", true),
    connection(2, "a"),
  ];
  const memory = createMemoryDb([[core_users_sso, rows]]);
  const store = drizzleSsoConnectionStore(
    memory.db as unknown as Parameters<typeof drizzleSsoConnectionStore>[0],
  );
  await store.savePreferences({
    userId: 1,
    sync: {},
    sources: { avatar: "a", firstName: "b", lastName: "c" },
  });
  await store.savePreferences({
    userId: 1,
    sync: { a: true, b: false },
    sources: { avatar: "b", firstName: null },
  });
  const flags = memory.rows(core_users_sso).map(row => row.syncOnSignIn);
  expect(flags).toEqual([true, false, true, false]);
  expect(await store.listSources(1)).toEqual([
    { field: "avatar", providerId: "b" },
    { field: "lastName", providerId: "c" },
  ]);
});
