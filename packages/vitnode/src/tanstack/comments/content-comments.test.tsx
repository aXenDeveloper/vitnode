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
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { AuthUser } from "../auth/state";
import type { ContentCommentNode, ContentCommentsThreadPage } from "./thread";

import { sessionQueryOptions } from "../auth/session-query";
import { configureIntl, resetIntlRuntime } from "../i18n";
import { ContentComments } from "./content-comments";
import { openContentCommentComposer } from "./item";
import { COMMENT_SORT_COOKIE_NAME, saveCommentSort } from "./sort-cookie";
import { useContentComments } from "./use-content-comments";

const QUERY_KEY = ["comments", 1];

const user = { id: 7, name: "Test", nameCode: "test" } as AuthUser;

const comment = (id: number): ContentCommentNode<{ text: string }, number> => ({
  deleted: null,
  depth: 1,
  hidden: false,
  hiddenReason: null,
  id,
  parentId: null,
  record: { text: `comment ${id}` },
  removed: false,
});

const mount = async (
  count: number,
  {
    canCommentClosed,
    guest = false,
  }: {
    /** The record is closed; `null` while this visitor's rights load. */
    canCommentClosed?: boolean | null;
    guest?: boolean;
  } = {},
) => {
  let total = count;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClient.setQueryData(sessionQueryOptions().queryKey, {
    user: guest ? null : user,
  });

  let allow: (canComment: boolean) => void = () => undefined;
  const Thread = () => {
    const [rights, setRights] = useState(canCommentClosed);
    allow = setRights;
    const comments = useContentComments({
      ...(rights === undefined
        ? {}
        : { canCommentClosed: rights, closed: true }),
      create: async () => await Promise.resolve(Response.json({ id: 1 })),
      maxDepth: 2,
      queryKey: QUERY_KEY,
      thread: async () => {
        const page: ContentCommentsThreadPage<{ text: string }, number> = {
          items: Array.from({ length: total }, (_, index) =>
            comment(index + 1),
          ),
          pageInfo: { endCursor: null, hasNextPage: false, totalCount: total },
          replyCount: total,
          truncated: false,
        };

        return await Promise.resolve({
          json: async () => await Promise.resolve(page),
          ok: true as const,
          status: 200 as const,
        });
      },
    });

    return (
      <ContentComments
        comments={comments}
        hideClosedNotice={canCommentClosed !== undefined}
      />
    );
  };

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/topics/1"] }),
    routeTree: createRootRoute({ component: Thread }),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  if (canCommentClosed === null) {
    await waitFor(() => {
      expect(document.querySelector("#comment-1")).not.toBeNull();
    });
  } else {
    await screen.findByText(
      `core.comments.compose.${guest ? "sign_in" : "open"}`,
    );
  }

  return {
    /** The answer about this visitor's rights arrives. */
    allow: (canComment: boolean) => {
      act(() => {
        allow(canComment);
      });
    },
    /** Another member's comment arrives while the thread is open. */
    arrive: async () => {
      total += 1;
      await act(async () => {
        await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      });
    },
  };
};

const scrollTo = async (top: number) => {
  await act(async () => {
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: top,
    });
    window.dispatchEvent(new Event("scroll"));
    await Promise.resolve();
  });
};

const openComposer = async () => {
  fireEvent.click(screen.getByText("core.comments.compose.open"));

  return await screen.findByRole("form", {
    name: "core.comments.form.body_label",
  });
};

// Loads the editor once, so no test waits for it.
beforeAll(async () => {
  await openContentCommentComposer(() => undefined);
}, 60_000);

beforeEach(() => {
  configureIntl({
    fetchMessages: async () =>
      await Promise.resolve({ locale: "en", messages: {} }),
    i18n: { defaultLocale: "en", locales: [{ code: "en", name: "English" }] },
  });
});

afterEach(async () => {
  await scrollTo(0);
  document.cookie = `${COMMENT_SORT_COOKIE_NAME}=; path=/; max-age=0`;
  resetIntlRuntime();
});

describe("ContentComments drafts", () => {
  it("asks a guest to sign in and brings them back", async () => {
    await mount(2, { guest: true });

    const link = screen.getByRole("link", {
      name: "core.comments.compose.sign_in",
    });
    expect(
      new URL(link.getAttribute("href") ?? "", "https://a.test").search,
    ).toBe("?returnTo=%2Ftopics%2F1");
    expect(screen.queryByText("core.comments.compose.open")).toBeNull();
  });

  it("keeps an open reply mounted when its comment scrolls far away", async () => {
    await mount(60);
    fireEvent.click(screen.getAllByText("core.comments.write_reply")[0]);
    const form = await screen.findByRole(
      "form",
      { name: "core.comments.form.answer_label" },
      // The form is loaded on demand, slowly on a busy machine.
      { timeout: 4000 },
    );
    const second = document.querySelector("#comment-2");
    expect(second?.isConnected).toBe(true);

    await scrollTo(10_000);

    await waitFor(() => {
      expect(second?.isConnected).toBe(false);
    });
    expect(form.isConnected).toBe(true);
  }, 15_000);

  it("keeps a new comment being written when the sort changes", async () => {
    await mount(2);
    const form = await openComposer();

    act(() => {
      saveCommentSort("newest");
    });

    expect(form.isConnected).toBe(true);
  });

  it("keeps a first comment being written when another arrives", async () => {
    saveCommentSort("newest");
    const { arrive } = await mount(0);
    const form = await openComposer();

    await arrive();

    await waitFor(() => {
      expect(document.querySelector("#comment-1")).not.toBeNull();
    });
    expect(form.isConnected).toBe(true);

    fireEvent.click(
      within(form).getByRole("button", { name: "core.comments.form.cancel" }),
    );
    await waitFor(() => {
      expect(
        screen
          .getByText("core.comments.compose.open")
          .closest("[data-sort-composer]"),
      ).not.toBeNull();
    });
  });
});

describe("ContentComments of a closed record", () => {
  const pending = { canCommentClosed: null };

  it("puts a moderator's late composer below the replies, whatever the sort", async () => {
    saveCommentSort("newest");
    const { allow } = await mount(2, pending);
    expect(screen.queryByText("core.comments.compose.title")).toBeNull();

    allow(true);

    const composer = await screen.findByText("core.comments.compose.open");
    expect(composer.closest("[data-sort-composer]")).toBeNull();
    const position = document
      .querySelector("#comment-1")
      ?.compareDocumentPosition(composer);
    expect((position ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("shows other visitors neither a skeleton nor a notice", async () => {
    const { allow } = await mount(2, pending);

    allow(false);

    expect(screen.queryByText("core.comments.compose.title")).toBeNull();
    expect(screen.queryByText("core.comments.closed.title")).toBeNull();
  });

  it("keeps a composer that was there from the start above the newest", async () => {
    saveCommentSort("newest");
    await mount(2, { canCommentClosed: true });

    expect(
      screen
        .getByText("core.comments.compose.open")
        .closest("[data-sort-composer]"),
    ).not.toBeNull();
  });
});
