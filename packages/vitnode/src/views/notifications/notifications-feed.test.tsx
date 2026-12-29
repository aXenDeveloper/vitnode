import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { NotificationsFeedState } from "./notifications-feed";

import { NotificationsFeed } from "./notifications-feed";

afterEach(cleanup);

const mount = (options: Partial<NotificationsFeedState>) => {
  const fetchNextPage = vi.fn();
  const refetch = vi.fn();

  render(
    <NotificationsFeed
      feed={{
        fetchNextPage,
        hasNextPage: false,
        isError: true,
        isFetching: false,
        isFetchingNextPage: false,
        isFetchNextPageError: false,
        isPending: false,
        items: [],
        refetch,
        ...options,
      }}
      filter="all"
      label="Notifications"
      onArchive={vi.fn()}
      onOpen={vi.fn()}
      onToggleRead={vi.fn()}
    />,
  );

  return { fetchNextPage, refetch };
};

it("hides stale items and stops pagination when access is denied", () => {
  const date = "2026-01-01T12:00:00Z";
  const { fetchNextPage } = mount({
    forbidden: true,
    hasNextPage: true,
    items: [
      {
        activitySeq: 1,
        actorCount: 0,
        actors: [],
        body: null,
        category: "mentions",
        createdAt: date,
        eventCount: 1,
        id: 1,
        lastActivityAt: date,
        pluginId: "core",
        readAt: null,
        subject: null,
        target: null,
        title: "Cached notification",
        type: "core.mention",
        unread: true,
      },
    ],
  });

  expect(screen.getByRole("alert").textContent).toContain(
    "core.global.errors.403.desc",
  );
  expect(screen.queryByText("Cached notification")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
  expect(fetchNextPage).not.toHaveBeenCalled();
});

it("retries the first page on demand after a transient failure", () => {
  const { fetchNextPage, refetch } = mount({ hasNextPage: true });

  expect(fetchNextPage).not.toHaveBeenCalled();
  expect(refetch).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole("button", { name: "core.global.notifications.retry" }),
  );
  expect(refetch).toHaveBeenCalledTimes(1);
});
