import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { toast } from "sonner";
import { IntlProvider } from "use-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { MfaRotationResult } from "./mfa-contract";

import { configureIntl } from "../i18n/runtime";
import { MfaSignInStep } from "./mfa-sign-in-step";
import {
  type AuthTransport,
  authTransport,
  resetAuthTransport,
  setAuthTransport,
} from "./transport";

const ROTATION = {
  rotationToken: "synthetic-rotation-token",
  secret: "A".repeat(32),
  uri: "otpauth://totp/Site:jan?secret=AAAA",
};
const CODES = ["aaaaa-bbbbb", "ccccc-ddddd"];
const TEXT = "core.auth.mfa_rotation";
const CODE_LIST = "core.auth.settings.two_factor.recovery_codes";

/** Every namespace present; `use-intl` answers with keys here. */
const messages = {
  core: {
    auth: { mfa_rotation: {}, settings: { two_factor: {} }, sign_in: {} },
    global: {},
  },
};

const signedIn: MfaRotationResult = {
  ok: true,
  recoveryCodes: CODES,
  signIn: { status: "signed_in" },
};

const enter = (code: string) => {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: code } });
};

/** The rotation step, reached with a code of the old app. */
const mount = async (finishMfaRotation: AuthTransport["finishMfaRotation"]) => {
  const finishMfaSignIn = vi.fn<AuthTransport["finishMfaSignIn"]>(async () =>
    Promise.resolve({
      ok: false,
      reason: "rotation_required",
      rotation: ROTATION,
    }),
  );
  const readSession = vi.fn(async () => Promise.reject(new Error("offline")));
  setAuthTransport({
    ...authTransport(),
    finishMfaRotation,
    finishMfaSignIn,
    readSession,
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const on = {
    onCancel: vi.fn(),
    onDeletionHold: vi.fn(),
    onSignedIn: vi.fn(),
  };
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <MfaSignInStep
          challenge={{
            challengeToken: "synthetic-challenge-token",
            method: "password",
            methods: ["totp"],
          }}
          {...on}
        />
      ),
    }),
  });
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <IntlProvider locale="en" messages={messages as never} timeZone="UTC">
        <RouterProvider router={router as never} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("core.auth.sign_in.mfa.desc_current_app");
  enter("123456");
  fireEvent.click(
    screen.getByRole("button", { name: "core.auth.sign_in.mfa.submit" }),
  );
  await screen.findByText(`${TEXT}.scan.title`);
  await waitFor(() => {
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  });

  return { ...on, client, finishMfaSignIn, unmount };
};

const confirm = (code = "654321") => {
  enter(code);
  const button = screen.getByRole("button", { name: `${TEXT}.scan.submit` });
  fireEvent.click(button);

  return button;
};
const saveCodes = async () => {
  fireEvent.click(screen.getByText(`${CODE_LIST}.saved`));
  const done = screen.getByRole("button", { name: `${CODE_LIST}.done` });
  await waitFor(() => {
    expect(done.hasAttribute("disabled")).toBe(false);
  });
  fireEvent.click(done);
};

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  configureIntl({
    fetchMessages: async () =>
      await Promise.resolve({ locale: "en", messages: messages as never }),
    i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  });
  for (const kind of ["error", "success", "warning"] as const) {
    vi.spyOn(toast, kind).mockReturnValue(0);
  }
});

afterEach(() => {
  cleanup();
  resetAuthTransport();
  vi.restoreAllMocks();
});

it("shows the recovery codes once and goes on only when they are saved", async () => {
  const answer = Promise.withResolvers<MfaRotationResult>();
  const rotate = vi.fn<AuthTransport["finishMfaRotation"]>(
    async () => await answer.promise,
  );
  const h = await mount(rotate);

  // A second answer would be "expired" and take the codes away.
  const button = confirm();
  await waitFor(() => {
    expect(rotate).toHaveBeenCalled();
  });
  fireEvent.click(button);
  fireEvent.submit(button.closest("form") as HTMLFormElement);
  const back = screen.getByRole("button", { name: `${TEXT}.scan.back` });
  expect(back.hasAttribute("disabled")).toBe(true);
  answer.resolve(signedIn);

  expect(await screen.findByText(CODES[0])).toBeTruthy();
  expect(rotate.mock.calls).toEqual([
    [{ code: "654321", rotationToken: ROTATION.rotationToken }],
  ]);
  const done = screen.getByRole("button", { name: `${CODE_LIST}.done` });
  fireEvent.click(done);
  expect(h.onSignedIn).not.toHaveBeenCalled();

  await saveCodes();
  await waitFor(() => {
    expect(h.onSignedIn).toHaveBeenCalledOnce();
  });
  expect(h.onCancel).not.toHaveBeenCalled();
});

it("keeps the new secret and the codes out of the query cache", async () => {
  const h = await mount(async () => Promise.resolve(signedIn));
  const cached = () =>
    JSON.stringify(
      h.client
        .getQueryCache()
        .getAll()
        .map(({ queryKey, state }) => [queryKey, state.data]),
    );

  expect(cached()).not.toContain(ROTATION.secret);
  confirm();
  await screen.findByText(CODES[0]);
  for (const secret of [ROTATION.rotationToken, ...CODES]) {
    expect(cached()).not.toContain(secret);
  }
  h.unmount();
  expect(document.body.textContent).toBe("");
});

it("goes back without replacing anything", async () => {
  const rotate = vi.fn<AuthTransport["finishMfaRotation"]>();
  const h = await mount(rotate);

  fireEvent.click(screen.getByRole("button", { name: `${TEXT}.scan.back` }));

  expect(h.onCancel).toHaveBeenCalledOnce();
  expect(rotate).not.toHaveBeenCalled();
});

it("lets a wrong code be typed again", async () => {
  // The field would shake, and the test DOM has no animations.
  vi.spyOn(window, "matchMedia").mockReturnValue({
    addEventListener: vi.fn(),
    matches: true,
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList);
  const rotate = vi
    .fn<AuthTransport["finishMfaRotation"]>()
    .mockResolvedValueOnce({ ok: false, reason: "invalid" })
    .mockResolvedValueOnce(signedIn);
  const h = await mount(rotate);

  confirm("111111");
  expect(await screen.findByText(`${TEXT}.scan.code_wrong`)).toBeTruthy();
  confirm();

  expect(await screen.findByText(CODES[0])).toBeTruthy();
  expect(h.onCancel).not.toHaveBeenCalled();
});

it.each([
  ["expired", `${TEXT}.expired.title`, true],
  ["rate_limited", `${TEXT}.rate_limited.title`, false],
  ["server_error", "core.global.errors.title", false],
] as const)(
  "says what happened after %s",
  async (reason, title, startsOver) => {
    const h = await mount(async () => Promise.resolve({ ok: false, reason }));

    confirm();

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(title, expect.anything());
    });
    expect(h.onCancel).toHaveBeenCalledTimes(startsOver ? 1 : 0);
    expect(h.onSignedIn).not.toHaveBeenCalled();
  },
);

it("sends the member back to sign in when no session started", async () => {
  const h = await mount(async () =>
    Promise.resolve({ ...signedIn, signIn: { status: "sign_in_again" } }),
  );
  confirm();
  await screen.findByText(CODES[0]);
  expect(h.onCancel).not.toHaveBeenCalled();

  await saveCodes();

  await waitFor(() => {
    expect(h.onCancel).toHaveBeenCalledOnce();
  });
  expect(toast.warning).toHaveBeenCalledOnce();
  expect(h.onSignedIn).not.toHaveBeenCalled();
});

it("hands a scheduled deletion on after the codes are saved", async () => {
  const hold = {
    scheduledAt: new Date("2027-01-24T12:00:00.000Z"),
    token: "synthetic-hold-token",
  };
  const h = await mount(async () =>
    Promise.resolve({ ...signedIn, signIn: { hold, status: "deletion_hold" } }),
  );
  confirm();
  await screen.findByText(CODES[0]);
  expect(h.onDeletionHold).not.toHaveBeenCalled();

  await saveCodes();

  await waitFor(() => {
    expect(h.onDeletionHold).toHaveBeenCalledExactlyOnceWith({
      ...hold,
      method: "password",
    });
  });
  expect(h.onSignedIn).not.toHaveBeenCalled();
});
