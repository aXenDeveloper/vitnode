import { expect, it, vi } from "vitest";

import type { UniversalFetcher } from "@/tanstack/fetcher";

import { createAuthTransport } from "./create-transport";

it.each([false, true])(
  "limits session cookie relay to server session changes (server = %s)",
  async server => {
    const request = vi.fn(
      async (_input: { allowSaveCookies?: boolean; path: string }) =>
        await Promise.resolve(Response.json({})),
    );
    const auth = createAuthTransport(
      request as unknown as UniversalFetcher,
      server ? { allowSaveCookies: true } : undefined,
    );
    const credentials = {
      email: "user@example.com",
      password: "example-password",
    };
    const email = { captchaToken: "test", email: credentials.email };
    const token = "example-test-token";
    await auth.signIn(credentials);
    await auth.signOut({});
    await auth.readSession();
    await auth.requestPasswordReset(email);
    await auth.changePasswordFromReset({
      password: credentials.password,
      userId: 7,
      token,
    });
    await auth.resendEmailVerification(email);
    await auth.verifyEmail({ token });

    expect(
      request.mock.calls
        .filter(([input]) => input.allowSaveCookies)
        .map(([input]) => input.path),
    ).toEqual(server ? ["/sign_in", "/sign_out"] : []);
    expect(request).toHaveBeenCalledTimes(7);
  },
);

it("sends a code as it always did, and a signed answer in a body", async () => {
  const request = vi.fn(async (_input: object) =>
    Promise.resolve(Response.json({})),
  );
  const auth = createAuthTransport(request as unknown as UniversalFetcher);
  const attempt = { providerId: "acme", state: "s-1" };

  await auth.completeSso({ ...attempt, code: "c-1", user: "u" });
  await auth.completeSso({ ...attempt, assertion: { "openid.sig": "a+b=" } });

  expect(request.mock.calls.map(([input]) => input)).toEqual([
    expect.objectContaining({
      args: {
        params: { providerId: "acme" },
        query: { code: "c-1", state: "s-1", user: "u" },
      },
      method: "get",
    }),
    expect.objectContaining({
      args: {
        body: { assertion: { "openid.sig": "a+b=" }, state: "s-1" },
        params: { providerId: "acme" },
      },
      method: "post",
    }),
  ]);
});
