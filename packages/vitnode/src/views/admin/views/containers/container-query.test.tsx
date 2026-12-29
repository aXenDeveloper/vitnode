import {
  onlineManager,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createVitNodeQueryClient } from "@/lib/query-client";

import type { ContentContainerApiTarget } from "./container-request";

import {
  contentContainerPoliciesQuery,
  contentContainerUsageQuery,
} from "./container-query";
import * as containerRequest from "./container-request";

const args = {
  definitionId: "test.category",
  id: 4,
  target: {} as ContentContainerApiTarget,
};

const setup = () => {
  const queryClient = createVitNodeQueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  return { queryClient, wrapper };
};

afterEach(() => {
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe("container dialogs", () => {
  it("reads what a container holds again on every open", async () => {
    const read = vi
      .spyOn(containerRequest, "fetchContentContainerUsage")
      .mockResolvedValue([]);
    const { queryClient, wrapper } = setup();
    const open = () =>
      renderHook(() => useQuery(contentContainerUsageQuery(args)), { wrapper });

    const first = open();
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    first.unmount();
    await waitFor(() => {
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    });
    const second = open();

    expect(second.result.current.isPending).toBe(true);
    await waitFor(() => {
      expect(read).toHaveBeenCalledTimes(2);
    });
  });

  it("reads the policies again on every open, but not under an open form", async () => {
    const read = vi
      .spyOn(containerRequest, "fetchContentContainerPolicies")
      .mockResolvedValue({ contentTypes: [], overrides: {} } as never);
    const { queryClient, wrapper } = setup();
    const open = () =>
      renderHook(() => useQuery(contentContainerPoliciesQuery(args)), {
        wrapper,
      });

    const first = open();
    await waitFor(() => {
      expect(first.result.current.isSuccess).toBe(true);
    });
    queryClient.mount();
    await act(async () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
      await Promise.resolve();
    });
    expect(read).toHaveBeenCalledOnce();

    first.unmount();
    await waitFor(() => {
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    });
    open();
    await waitFor(() => {
      expect(read).toHaveBeenCalledTimes(2);
    });
    queryClient.unmount();
  });
});
