import type { AnalyticsReport } from "@vitnode/api/lib/analytics/contract";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnalyticsExportMenu } from "./export-menu";

const T = "admin.analytics.export";

const report = {
  cutoff: "2026-12-25T08:08:24.398Z",
  range: { days: 30, end: "2026-12-24", preset: "30d", start: "2026-11-25" },
  report: "content",
  revision: "r1",
} as AnalyticsReport;

const exportWith = async (response: Response) => {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  const onRefresh = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  render(
    <AnalyticsExportMenu
      data={report}
      onRefresh={onRefresh}
      search={{ sort: "reactions" }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: `${T}.label` }));
  fireEvent.click(await screen.findByRole("menuitem", { name: `${T}.csv` }));

  return { fetchMock, onRefresh };
};

/** The action button of the failure toast, as sonner would run it. */
const actionOf = (call: unknown) =>
  (call as { action?: { label: string; onClick: () => void } }).action;

describe("AnalyticsExportMenu", () => {
  const saved: string[] = [];

  beforeEach(() => {
    saved.length = 0;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function click(this: HTMLAnchorElement) {
        saved.push(this.download);
      },
    );
    vi.spyOn(toast, "success").mockReturnValue(1);
    vi.spyOn(toast, "error").mockReturnValue(1);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("saves the report on screen: same cutoff, revision and order", async () => {
    const { fetchMock } = await exportWith(new Response("report\n"));

    await waitFor(() => {
      expect(saved).toEqual([
        "vitnode-analytics-content-2026-11-25_2026-12-24.csv",
      ]);
    });
    const [request] = fetchMock.mock.calls[0] ?? [];
    const url = new URL(
      request instanceof Request ? request.url : String(request),
      "http://localhost",
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      cutoff: report.cutoff,
      revision: "r1",
      sort: "reactions",
    });
  });

  it("offers to refresh when the numbers changed since", async () => {
    const { onRefresh } = await exportWith(
      Response.json({ code: "stale" }, { status: 409 }),
    );

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        `${T}.stale.title`,
        expect.anything(),
      );
    });
    expect(saved).toEqual([]);
    actionOf(vi.mocked(toast.error).mock.calls[0]?.[1])?.onClick();
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        `${T}.stale.done`,
        expect.anything(),
      );
    });
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("never saves a file that broke off halfway, and offers a retry", async () => {
    const encoder = new TextEncoder();
    await exportWith(
      new Response(
        new ReadableStream({
          pull: controller => {
            controller.error(new TypeError("network error"));
          },
          start: controller => {
            controller.enqueue(encoder.encode("report,section\n"));
          },
        }),
      ),
    );

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        `${T}.error.title`,
        expect.anything(),
      );
    });
    expect(saved).toEqual([]);
    expect(actionOf(vi.mocked(toast.error).mock.calls[0]?.[1])?.label).toBe(
      `${T}.error.retry`,
    );
  });

  it("says so when the permission was taken away meanwhile", async () => {
    await exportWith(Response.json({}, { status: 403 }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        `${T}.denied.title`,
        expect.objectContaining({ action: undefined }),
      );
    });
  });
});
