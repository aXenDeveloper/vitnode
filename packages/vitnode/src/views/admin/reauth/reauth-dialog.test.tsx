import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AdminReauthRequest } from "@/lib/fetcher/admin-reauth";

import { adminReauthActionKey } from "./reauth-actions";
import { AdminReauthDialog, readReauthAnswer } from "./reauth-dialog";

const REQUEST: AdminReauthRequest = {
  method: "put",
  methods: ["password"],
  module: "admin/users",
  params: { id: "7" },
  path: "/{id}/password",
  plugin: "@vitnode/core",
};

const json = (
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json", ...headers },
    status,
  });

const renderDialog = (request: AdminReauthRequest = REQUEST) => {
  const onClose = vi.fn();
  const onExpired = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}} timeZone="UTC">
      <AdminReauthDialog
        onClose={onClose}
        onExpired={onExpired}
        request={request}
      />
    </IntlProvider>,
  );

  return { onClose, onExpired };
};

const typePassword = (value: string) => {
  fireEvent.change(screen.getByLabelText("admin.global.reauth.password"), {
    target: { value },
  });
  fireEvent.click(
    screen.getByRole("button", {
      name: /admin.global.reauth.confirm_password/,
    }),
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AdminReauthDialog", () => {
  it("names the change and its target", () => {
    renderDialog();

    expect(screen.getByText("admin.global.reauth.change")).toBeTruthy();
    expect(screen.getByText("admin.global.reauth.target")).toBeTruthy();
  });

  it("confirms, then applies only on the explicit final click", async () => {
    const fetchMock = vi.fn(
      async () =>
        await Promise.resolve(
          json({ freshUntil: new Date().toISOString() }, 200),
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { onClose } = renderDialog();

    typePassword("secret");

    const apply = await screen.findByRole("button", {
      name: /admin.global.reauth.apply/,
    });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(apply);

    expect(onClose).toHaveBeenCalledExactlyOnceWith("confirmed");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("keeps asking after a wrong password and clears the field", async () => {
    // The field's error shake needs the Web Animations API, which the test DOM
    // leaves out; reduced motion skips it, as it does for real users.
    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          addEventListener: () => {},
          matches: query.includes("reduce"),
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          await Promise.resolve(json({ code: "ADMIN_REAUTH_FAILED" }, 403)),
      ),
    );
    const { onClose } = renderDialog();

    typePassword("wrong");

    // Said once, in the alert: no field error repeating it, and the cleared
    // field is not flagged as empty.
    await waitFor(() => {
      expect(screen.getAllByText("admin.global.reauth.failed")).toHaveLength(1);
    });
    expect(
      screen.queryByText("admin.global.reauth.password_required"),
    ).toBeNull();
    expect(
      (
        screen.getByLabelText(
          "admin.global.reauth.password",
        ) as HTMLInputElement
      ).value,
    ).toBe("");
    expect(
      screen.queryByRole("button", { name: /admin.global.reauth.apply/ }),
    ).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("declines on cancel without sending anything", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { onClose } = renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "core.global.cancel" }));

    expect(onClose).toHaveBeenCalledExactlyOnceWith("declined");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("waits out a cooldown instead of retrying", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          await Promise.resolve(
            json({ retryAfter: 90 }, 429, { "retry-after": "90" }),
          ),
      ),
    );
    renderDialog();

    typePassword("secret");

    await screen.findByText("admin.global.reauth.throttled");
    expect(
      (
        screen.getByRole("button", {
          name: /admin.global.reauth.confirm_password/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("sends the administrator to sign in when the session ended", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => await Promise.resolve(new Response(null, { status: 403 })),
      ),
    );
    const { onClose, onExpired } = renderDialog();

    typePassword("secret");
    await screen.findByText("admin.global.reauth.expired");
    fireEvent.click(screen.getByRole("button", { name: "core.global.cancel" }));

    expect(onExpired).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledWith("declined");
  });

  it("explains recovery when the account has nothing to confirm with", () => {
    renderDialog({ ...REQUEST, methods: [] });

    expect(screen.getByText("admin.global.reauth.no_method")).toBeTruthy();
    expect(screen.queryByLabelText("admin.global.reauth.password")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /admin.global.reauth.use_passkey/ }),
    ).toBeNull();
  });
});

describe("readReauthAnswer", () => {
  it.each([
    [json({ freshUntil: "x" }, 200), { kind: "confirmed" }],
    [json({ code: "ADMIN_REAUTH_FAILED" }, 403), { kind: "failed" }],
    [new Response(null, { status: 403 }), { kind: "expired" }],
    [
      json({}, 429, { "retry-after": "30" }),
      { kind: "throttled", retryAt: 30_000 },
    ],
  ])("reads %#", async (response, expected) => {
    expect(await readReauthAnswer(response, 0)).toEqual(expected);
  });
});

describe("adminReauthActionKey", () => {
  it.each([
    [{ method: "post", module: "admin/staff", path: "/entry/{type}" }, "staff"],
    [{ method: "delete", module: "admin/users", path: "/{id}" }, "user_delete"],
    [{ method: "patch", module: "admin/users", path: "/{id}" }, "user_update"],
    [
      { method: "get", module: "admin/activity-logs", path: "/export" },
      "activity_export",
    ],
    [{ method: "post", module: "admin/plugins", path: "/x" }, "other"],
  ])("names %o", (request, key) => {
    expect(adminReauthActionKey(request)).toBe(key);
  });
});
