// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ForumPerson } from "./forum-data";

import { useTopicStaff } from "./topic-staff";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@vitnode/core/tanstack/fetcher", () => ({ fetcher: read }));

const person = (id: number) => ({ id }) as NonNullable<ForumPerson>;
const container = document.createElement("div");
let staff: ReturnType<typeof useTopicStaff>;
let root: ReturnType<typeof createRoot>;

const Replies = () => {
  staff = useTopicStaff(5, [{ author: person(1) }, { author: person(2) }]);

  return null;
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(container);
  act(() => {
    root.render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <Replies />
      </QueryClientProvider>,
    );
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  vi.unstubAllGlobals();
  read.mockReset();
});

read.mockResolvedValueOnce({ status: 500 });
it("says that the staff could not be loaded, and recovers on a retry", async () => {
  await vi.waitFor(() => {
    expect(staff.isError).toBe(true);
  });
  expect(staff.isStaff(person(2))).toBe(false);

  read.mockResolvedValueOnce({
    json: async () => await Promise.resolve({ ids: [2] }),
    status: 200,
  });
  await act(async () => {
    staff.retry();
    await Promise.resolve();
  });

  await vi.waitFor(() => {
    expect(staff.isStaff(person(2))).toBe(true);
  });
  expect(staff.isError).toBe(false);
  expect(staff.isStaff(person(1))).toBe(false);
  expect(staff.isStaff(null)).toBe(false);
});
