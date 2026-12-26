import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SESSION_QUERY_KEY } from "@vitnode/core/tanstack/auth";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { expect, it, vi } from "vitest";

import * as courseClient from "@/client";
import en from "@/locales/en.json";

import { Screen } from "./shell";

it("keeps the draft on a failed clock refresh but hides the player if access is revoked", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const client = new QueryClient();
  client.setQueryData(SESSION_QUERY_KEY, { user: { id: 8 } });
  const read = { type: "view", courseId: 3, itemId: "timed" } as const;
  const queryKey = ["@vitnode/course", 8, read];
  client.setQueryData(queryKey, {
    active: { deadline: "2026-01-01T10:00:05.000Z" },
  });
  let fail: (error: Error) => void = () => {
    throw new Error("Missing clock request");
  };
  const learn = vi.spyOn(courseClient, "learn").mockImplementationOnce(
    async () =>
      await new Promise((_, reject) => {
        fail = reject;
      }),
  );
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <IntlProvider locale="en" messages={en}>
            <Screen read={read}>{() => <textarea />}</Screen>
          </IntlProvider>
        </QueryClientProvider>,
      ),
    );
    const draft = container.querySelector("textarea")!;
    draft.value = "unsaved";
    await act(async () => {
      fail(new Error("offline"));
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(container.textContent).toContain(
      en["@vitnode/course"].learn.refresh_error,
    );
    expect(container.querySelector("textarea")).toBe(draft);
    expect(draft.value).toBe("unsaved");
    learn.mockRejectedValueOnce(new Error("Forbidden", { cause: 403 }));
    await act(async () => {
      await client.refetchQueries({ queryKey });
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(container.querySelector("textarea")).toBeNull();
    expect(container.textContent).toContain(
      en["@vitnode/course"].learn.load_error,
    );
    expect(container.querySelector("button")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    client.clear();
    learn.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
