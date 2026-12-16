import { afterEach, describe, expect, it, vi } from "vitest";

import type { AdminReauthHost } from "./admin-reauth";

import {
  readAdminReauthRequired,
  registerAdminReauthHost,
  withAdminReauth,
} from "./admin-reauth";

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });

const required = () =>
  json(
    { code: "ADMIN_REAUTH_REQUIRED", methods: ["password", "passkey"] },
    403,
  );

const describeRequest = () => ({
  method: "put",
  module: "admin/users",
  params: { id: "7" },
  path: "/{id}/password",
  plugin: "@vitnode/core",
});

let unregister: (() => void) | undefined;
const mount = (host: AdminReauthHost) => {
  unregister = registerAdminReauthHost(host);
};

afterEach(() => {
  unregister?.();
  unregister = undefined;
});

describe("readAdminReauthRequired", () => {
  it("reads the methods of a confirmation refusal without consuming the body", async () => {
    const response = required();

    expect(await readAdminReauthRequired(response)).toEqual([
      "password",
      "passkey",
    ]);
    expect(await response.json()).toMatchObject({
      code: "ADMIN_REAUTH_REQUIRED",
    });
  });

  it.each([
    ["a plain 403", new Response(null, { status: 403 })],
    ["a failed confirmation", json({ code: "ADMIN_REAUTH_FAILED" }, 403)],
    ["another status", json({ code: "ADMIN_REAUTH_REQUIRED" }, 400)],
  ])("ignores %s", async (_, response) => {
    expect(await readAdminReauthRequired(response)).toBeNull();
  });
});

describe("withAdminReauth", () => {
  it("sends the same request once more after a confirmed change", async () => {
    const host = vi.fn<AdminReauthHost>(
      async () => await Promise.resolve("confirmed"),
    );
    mount(host);
    const send = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(required())
      .mockResolvedValueOnce(json({ ok: true }, 200));

    const response = await withAdminReauth(send, describeRequest);

    expect(response.status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    expect(host).toHaveBeenCalledExactlyOnceWith({
      ...describeRequest(),
      methods: ["password", "passkey"],
    });
  });

  it("sends nothing more when the administrator declines", async () => {
    mount(async () => await Promise.resolve("declined"));
    const send = vi.fn<() => Promise<Response>>().mockResolvedValue(required());

    const response = await withAdminReauth(send, describeRequest);

    expect(response.status).toBe(403);
    expect(send).toHaveBeenCalledOnce();
  });

  it("never loops when the resent request is refused again", async () => {
    const host = vi.fn<AdminReauthHost>(
      async () => await Promise.resolve("confirmed"),
    );
    mount(host);
    const send = vi
      .fn<() => Promise<Response>>()
      .mockImplementation(async () => await Promise.resolve(required()));

    const response = await withAdminReauth(send, describeRequest);

    expect(response.status).toBe(403);
    expect(send).toHaveBeenCalledTimes(2);
    expect(host).toHaveBeenCalledOnce();
  });

  it.each([
    ["a permission refusal", () => new Response(null, { status: 403 })],
    ["a success", () => json({}, 200)],
  ])("leaves %s alone", async (_, make) => {
    const host = vi.fn<AdminReauthHost>();
    mount(host);
    const send = vi
      .fn<() => Promise<Response>>()
      .mockImplementation(async () => await Promise.resolve(make()));

    await withAdminReauth(send, describeRequest);

    expect(host).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledOnce();
  });

  it("passes the refusal through when no dialog is mounted", async () => {
    const send = vi.fn<() => Promise<Response>>().mockResolvedValue(required());

    expect((await withAdminReauth(send, describeRequest)).status).toBe(403);
    expect(send).toHaveBeenCalledOnce();
  });

  it("opens one dialog at a time: a second refusal meanwhile stays refused", async () => {
    let finish: (outcome: "confirmed") => void = () => {};
    const host = vi.fn<AdminReauthHost>(
      async () =>
        await new Promise(resolve => {
          finish = resolve;
        }),
    );
    mount(host);
    const first = withAdminReauth(
      vi
        .fn<() => Promise<Response>>()
        .mockResolvedValueOnce(required())
        .mockResolvedValueOnce(json({}, 200)),
      describeRequest,
    );
    await vi.waitFor(() => {
      expect(host).toHaveBeenCalledOnce();
    });

    const second = await withAdminReauth(
      vi.fn<() => Promise<Response>>().mockResolvedValue(required()),
      describeRequest,
    );
    finish("confirmed");

    expect(second.status).toBe(403);
    expect((await first).status).toBe(200);
    expect(host).toHaveBeenCalledOnce();
  });
});
