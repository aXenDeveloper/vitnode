import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthUser } from "../auth/state";
import type { ContentFollowApiResponse, ContentFollowState } from "./query";

import { sessionQueryOptions } from "../auth/session-query";
import { configureIntl, resetIntlRuntime } from "../i18n";
import { ContentFollowButton } from "./follow-button";

const respond = (
  status: number,
  body: unknown = null,
): ContentFollowApiResponse => ({
  json: async () => await Promise.resolve(body),
  ok: status >= 200 && status < 300,
  status,
});

const user = { id: 7 } as AuthUser;

const NOT_FOLLOWING: ContentFollowState = {
  anonymous: false,
  availableDelivery: {
    emailModes: ["none", "immediate", "daily"],
    inApp: true,
  },
  delivery: null,
  followerCount: 3,
  following: false,
};

const FOLLOWING: ContentFollowState = {
  ...NOT_FOLLOWING,
  delivery: { email: "none", inApp: true },
  following: true,
};

const NO_EMAIL: ContentFollowState = {
  ...NOT_FOLLOWING,
  availableDelivery: { emailModes: ["none"], inApp: true },
};

const following = (
  delivery: NonNullable<ContentFollowState["delivery"]>,
  base: ContentFollowState = FOLLOWING,
): ContentFollowState => ({ ...base, delivery, following: true });

const handlers = ({
  read = NOT_FOLLOWING,
  save = FOLLOWING,
}: { read?: ContentFollowState; save?: ContentFollowState } = {}) => ({
  followers: vi.fn(
    async () =>
      await Promise.resolve(
        respond(200, { anonymousCount: 0, edges: [], nextCursor: null }),
      ),
  ),
  read: vi.fn(async () => await Promise.resolve(respond(200, read))),
  save: vi.fn(async () => await Promise.resolve(respond(200, save))),
  unfollow: vi.fn(async () => await Promise.resolve(respond(204))),
});

const mount = (
  config: ReturnType<typeof handlers>,
  { signedIn = true } = {},
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(sessionQueryOptions().queryKey, {
    user: signedIn ? user : null,
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/topics/1?page=2"] }),
    routeTree: createRootRoute({
      component: () => (
        <ContentFollowButton contentTypeId="forum.topic" id={1} {...config} />
      ),
    }),
  });

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
};

// The toast handler ignores its click event, so the test calls it bare.
const isToastAction = (value: unknown): value is { onClick: () => void } =>
  typeof value === "object" &&
  value !== null &&
  "onClick" in value &&
  typeof value.onClick === "function";

const mainButton = async (name: "follow" | "following") =>
  await screen.findByRole("button", { name: `core.follow.${name}` });

const openPanel = async () => {
  fireEvent.click(
    await screen.findByRole("button", { name: "core.follow.menu_label" }),
  );

  return await screen.findByRole("dialog");
};

const submitPanel = (panel: HTMLElement) => {
  const submit = panel.querySelector("button[type=submit]");
  if (!(submit instanceof HTMLButtonElement)) throw new Error("No submit");
  fireEvent.click(submit);

  return submit;
};

beforeEach(() => {
  configureIntl({
    fetchMessages: async () =>
      await Promise.resolve({ locale: "en", messages: {} }),
    i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  });
});

afterEach(() => {
  resetIntlRuntime();
  vi.restoreAllMocks();
});

describe("ContentFollowButton", () => {
  it("sends a guest to sign in and back without reading follow state", async () => {
    const config = handlers();
    mount(config, { signedIn: false });

    const link = await screen.findByRole("link", {
      name: "core.follow.sign_in_to_follow",
    });
    const href = new URL(
      link.getAttribute("href") ?? "",
      "https://vitnode.invalid",
    );
    expect(href.pathname).toBe("/login");
    expect(href.searchParams.get("returnTo")).toBe("/topics/1?page=2");
    expect(config.read).not.toHaveBeenCalled();
  });

  it("offers a retry that reads again after the first read fails", async () => {
    const config = handlers();
    config.read.mockResolvedValueOnce(respond(500));
    mount(config);

    fireEvent.click(
      await screen.findByRole("button", { name: /core\.follow\.retry/ }),
    );

    expect((await mainButton("follow")).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(config.read).toHaveBeenCalledTimes(2);
  });

  it("follows with the account defaults without a toast", async () => {
    const success = vi.spyOn(toast, "success");
    const config = handlers();
    mount(config);

    fireEvent.click(await mainButton("follow"));

    expect((await mainButton("following")).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(config.save).toHaveBeenCalledExactlyOnceWith({});
    expect(success).not.toHaveBeenCalled();
  });

  it("unfollows from the Following button and Undo restores the delivery", async () => {
    const success = vi.spyOn(toast, "success");
    const delivery = { email: "daily", inApp: false } as const;
    const config = handlers({
      read: following(delivery),
      save: following(delivery),
    });
    // Like the server: once unfollowed, a read says so.
    config.unfollow.mockImplementation(async () => {
      config.read.mockResolvedValue(respond(200, NOT_FOLLOWING));

      return await Promise.resolve(respond(204));
    });
    mount(config);

    fireEvent.click(await mainButton("following"));

    expect((await mainButton("follow")).getAttribute("aria-pressed")).toBe(
      "false",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(config.unfollow).toHaveBeenCalledOnce();
    expect(success).toHaveBeenCalledExactlyOnceWith(
      "core.follow.toast.unfollowed",
      {
        action: { label: "core.follow.undo", onClick: expect.any(Function) },
        description: "core.follow.panel.silent",
      },
    );

    const action = success.mock.calls[0][1]?.action;
    if (!isToastAction(action)) throw new Error("The toast offers no Undo");
    act(() => {
      action.onClick();
    });

    expect((await mainButton("following")).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(config.save).toHaveBeenCalledExactlyOnceWith({
      anonymous: false,
      delivery,
    });
  });

  it.each([
    [500, "core.global.errors.internal_server_error"],
    [404, "core.follow.error.gone"],
  ])(
    "keeps Follow and shows an error toast when saving answers %i",
    async (status, description) => {
      const error = vi.spyOn(toast, "error");
      const config = handlers();
      config.save.mockResolvedValueOnce(respond(status));
      mount(config);

      fireEvent.click(await mainButton("follow"));

      await waitFor(() => {
        expect(error).toHaveBeenCalledWith("core.follow.error.title", {
          description,
        });
      });
      expect((await mainButton("follow")).getAttribute("aria-pressed")).toBe(
        "false",
      );
    },
  );

  it("offers no email rows when the site sends no email", async () => {
    mount(
      handlers({ read: following({ email: "none", inApp: true }, NO_EMAIL) }),
    );

    const panel = await openPanel();

    expect(
      within(panel)
        .getByRole("checkbox", { name: "core.follow.panel.in_app" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(within(panel).queryAllByRole("radio")).toHaveLength(0);
  });

  it("keeps Save disabled until the choice changes", async () => {
    mount(handlers({ read: following({ email: "none", inApp: true }) }));

    const panel = await openPanel();
    const submit = submitPanel(panel);

    expect(submit.disabled).toBe(true);
    fireEvent.click(
      within(panel).getByRole("radio", {
        name: "core.follow.panel.email_daily",
      }),
    );
    expect(submit.disabled).toBe(false);
  });

  it("saves in-app, email and anonymous together and closes the panel", async () => {
    const success = vi.spyOn(toast, "success");
    const config = handlers({
      read: following({ email: "none", inApp: true }),
      save: following({ email: "daily", inApp: false }),
    });
    mount(config);

    const panel = await openPanel();
    // Rows are labels; a click on the text is what a person does.
    fireEvent.click(within(panel).getByText("core.follow.panel.in_app"));
    fireEvent.click(within(panel).getByText("core.follow.panel.email_daily"));
    fireEvent.click(within(panel).getByText("core.follow.panel.anonymous"));
    expect(config.save).not.toHaveBeenCalled();
    submitPanel(panel);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(config.save).toHaveBeenCalledExactlyOnceWith({
      anonymous: true,
      delivery: { email: "daily", inApp: false },
    });
    expect(success).not.toHaveBeenCalled();
  });

  it("follows with the panel's choice before following", async () => {
    const config = handlers({
      save: following({ email: "immediate", inApp: true }),
    });
    mount(config);

    const panel = await openPanel();
    fireEvent.click(
      within(panel).getByRole("radio", {
        name: "core.follow.panel.email_immediate",
      }),
    );
    submitPanel(panel);

    expect((await mainButton("following")).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(config.save).toHaveBeenCalledExactlyOnceWith({
      anonymous: false,
      delivery: { email: "immediate", inApp: true },
    });
  });

  it("says nothing will notify once in-app and email are both off", async () => {
    mount(handlers({ read: following({ email: "daily", inApp: false }) }));

    const panel = await openPanel();
    expect(within(panel).queryByRole("status")).toBeNull();
    fireEvent.click(
      within(panel).getByRole("radio", {
        name: "core.follow.panel.email_none",
      }),
    );

    expect(within(panel).getByRole("status").textContent).toBe(
      "core.follow.panel.silent",
    );
  });
});
