import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { jsonResource } from "./json-resource";

const setup = (signedIn = true) => {
  const read = vi.fn<() => Promise<unknown>>().mockResolvedValue([{ id: 1 }]);
  const write = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
  const app = jsonResource({
    actor: () => (signedIn ? { id: 7 } : null),
    input: z.strictObject({ text: z.string() }),
    read,
    write,
  });
  const post = async (body: string, type = "application/json") =>
    app.request("/", {
      body,
      headers: { "content-type": type },
      method: "POST",
    });

  return { app, post, read, write };
};

describe("jsonResource", () => {
  it("denies unauthenticated access before callbacks", async () => {
    const { app, post, read, write } = setup(false);
    expect((await app.request("/")).status).toBe(401);
    expect((await post("{}")).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("passes decoded query values separately from the actor", async () => {
    const { app, read } = setup();
    await app.request("/?id=31&cursor=a%2Bb");
    expect(read).toHaveBeenCalledWith({ id: 7 }, { id: "31", cursor: "a+b" });
  });

  it("isolates the actor from input and rejects invalid payloads", async () => {
    const { app, post, read, write } = setup();
    const response = await app.request("/");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual([{ id: 1 }]);
    expect(read).toHaveBeenCalledWith({ id: 7 }, {});
    expect((await post("{}", "text/plain")).status).toBe(415);
    expect((await post("{")).status).toBe(400);
    expect((await post('{"text":"x","id":9}')).status).toBe(400);
    expect(write).not.toHaveBeenCalled();
    expect((await post('{"text":"x"}')).status).toBe(409);
    write.mockResolvedValueOnce(true);
    expect((await post('{"text":"x"}')).status).toBe(204);
    expect(write).toHaveBeenCalledWith({ id: 7 }, { text: "x" });
  });
});
