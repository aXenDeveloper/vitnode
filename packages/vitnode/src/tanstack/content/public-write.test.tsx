import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";

import { SESSION_QUERY_KEY } from "../auth/state";
import { useContentPublicWrite } from "./public-write";

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([
  ["posting_restricted", true],
  ["moderators_only", false],
])(
  "says why a write was refused with %s, and reads the session again: %s",
  async (code, stale) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(SESSION_QUERY_KEY, { user: null });
    const error = vi.spyOn(toast, "error").mockReturnValue(1);
    const { result } = renderHook(
      () => useContentPublicWrite({ fields: ["body"] }),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        ),
      },
    );

    let record: unknown;
    await act(async () => {
      record = await result.current.submit({} as never, async () =>
        Promise.resolve(
          Response.json(
            {
              code: "CONTENT_FORBIDDEN",
              contentTypeId: "test.topic",
              issues: [{ code, field: null, message: "" }],
            },
            { status: 403 },
          ),
        ),
      );
    });

    expect(record).toBeNull();
    expect(error).toHaveBeenCalledWith("core.global.content_write.title", {
      description: `core.global.content_write.issues.${code}`,
    });
    expect(queryClient.getQueryState(SESSION_QUERY_KEY)?.isInvalidated).toBe(
      stale,
    );
  },
);
