import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { afterEach, aroundEach, describe, expect, it, vi } from "vitest";

import { runInStartRequest } from "@/tests/start-request";

import type { ModcpReportDetail } from "./modcp-query";

import { ReportSidebar } from "./report-sidebar";

const DATA = {
  assignee: null,
  authors: [],
  current: { exists: true, hidden: false, registered: true, url: null },
  permissions: { actions: [], manage: true, warn: false },
  report: {
    createdAt: "2026-01-01T00:00:00.000Z",
    id: 1,
    pluginId: "@vitnode/forum",
    reason: "spam",
    resolution: null,
    resolvedAt: null,
    status: "new",
    targetId: "1",
    targetType: "forum.topic",
    updatedAt: "2026-01-01T00:00:00.000Z",
    version: 1,
  },
  reporter: null,
  snapshot: { title: "Topic" },
} as unknown as ModcpReportDetail;

const MODERATOR = {
  avatarColor: "101010",
  avatarUrl: null,
  id: 7,
  name: "Test",
  nameCode: "test",
  role: { color: null, id: 1, name: [] },
};

const API_ORIGIN = "http://api.test";

aroundEach(async runTest => {
  await runInStartRequest(`${API_ORIGIN}/modcp/reports/1`, runTest);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("ReportSidebar", () => {
  it("says the moderators failed to load and tries again", async () => {
    let isDown = true;
    vi.stubEnv("VITNODE_API_URL", API_ORIGIN);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: Request | string | URL) => {
        const url = input instanceof Request ? input.url : String(input);
        if (!url.includes("/assignees")) {
          return await Promise.resolve(Response.json([]));
        }

        return await Promise.resolve(
          isDown
            ? Response.json({}, { status: 503 })
            : Response.json([MODERATOR]),
        );
      }),
    );
    const router = createRouter({
      history: createMemoryHistory(),
      routeTree: createRootRoute({
        component: () => (
          <ReportSidebar
            data={DATA}
            onDone={async () => {
              await Promise.resolve();
            }}
            pluginName="Forum"
            typeLabel="Topic"
            userId={7}
          />
        ),
      }),
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <IntlProvider locale="en" messages={{}} timeZone="UTC">
          <RouterProvider router={router} />
        </IntlProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(
      await screen.findByRole("button", {
        name: "core.moderation.modcp.detail.details.unassigned",
      }),
    );
    const failure =
      "core.moderation.modcp.detail.details.assignees_load_failed";
    await screen.findByText(failure);

    isDown = false;
    fireEvent.click(
      screen.getByRole("menuitem", { name: "core.global.errors.try_again" }),
    );

    await screen.findByText(
      "core.moderation.modcp.detail.details.assign_to_me",
    );
    await waitFor(() => {
      expect(screen.queryByText(failure)).toBeNull();
    });
  });
});
