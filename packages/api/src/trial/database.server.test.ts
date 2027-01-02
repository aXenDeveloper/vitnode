import { describe, expect, it } from "vitest";

import { databaseAddressOf, isLocalDatabase } from "./database.server";

describe("databaseAddressOf", () => {
  it("reads the options of postgres.js", () => {
    expect(
      databaseAddressOf({
        $client: Object.assign(() => undefined, {
          options: {
            database: "site",
            host: ["db.example.com"],
            pass: "x",
            port: [5433],
            ssl: false,
            user: "app",
          },
        }),
      }),
    ).toEqual({
      database: "site",
      host: "db.example.com",
      password: "x",
      port: 5433,
      ssl: undefined,
      user: "app",
    });
  });

  it("reads the options of Bun.SQL", () => {
    expect(
      databaseAddressOf({
        $client: {
          options: { database: "site", hostname: "::1", username: "app" },
        },
      }),
    ).toMatchObject({ host: "::1", port: 5432, user: "app" });
  });

  it("does not guess for another driver", () => {
    expect(databaseAddressOf({ $client: {} })).toBeNull();
    expect(databaseAddressOf({})).toBeNull();
  });
});

describe("isLocalDatabase", () => {
  it.each(["localhost", "127.0.0.1", "::1", "/var/run/postgresql"])(
    "accepts %s",
    host => {
      expect(isLocalDatabase({ host })).toBe(true);
    },
  );

  it.each(["db", "10.0.0.5", "db.example.com", "localhost.example.com"])(
    "refuses %s",
    host => {
      expect(isLocalDatabase({ host })).toBe(false);
    },
  );
});
