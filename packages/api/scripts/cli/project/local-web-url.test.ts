import { describe, expect, it } from "vitest";

import { localWebUrl } from "./local-web-url";

const local = { VITNODE_WEB_URL: "http://localhost:3000" };

describe("localWebUrl", () => {
  it.each([
    { argv: [], env: local, expected: "http://localhost:4000", port: "4000" },
    { argv: [], env: {}, expected: "http://localhost:4000", port: "4000" },
    {
      argv: ["start", "--port", "5000"],
      env: local,
      expected: "http://localhost:5000",
      port: "4000",
    },
    {
      argv: ["start", "--port=5000"],
      env: local,
      expected: "http://localhost:5000",
      port: undefined,
    },
  ])(
    "follows PORT=$port and $argv to $expected",
    ({ argv, env, expected, port }) => {
      expect(localWebUrl({ argv, env, shell: { PORT: port } })).toBe(expected);
    },
  );

  it("changes only the port, not the loopback host", () => {
    expect(
      localWebUrl({
        argv: [],
        env: { VITNODE_WEB_URL: "http://127.0.0.1:3000" },
        shell: { PORT: "4000" },
      }),
    ).toBe("http://127.0.0.1:4000");
  });

  it("keeps a public URL", () => {
    expect(
      localWebUrl({
        argv: [],
        env: { VITNODE_WEB_URL: "https://community.example" },
        shell: { PORT: "8080" },
      }),
    ).toBeUndefined();
  });

  it("keeps a URL set in the shell, such as a mapped container port", () => {
    const shell = { PORT: "3000", VITNODE_WEB_URL: "http://localhost:8080" };

    expect(localWebUrl({ argv: [], env: shell, shell })).toBeUndefined();
  });

  it("keeps .env as it is when no port is given", () => {
    expect(
      localWebUrl({
        argv: ["build"],
        env: { ...local, PORT: "3005" },
        shell: {},
      }),
    ).toBeUndefined();
  });
});
