import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { createVitNodeQueryClient } from "@/lib/query-client";

import type { ContentScheduleListResult } from "../editorial-api";
import type { ContentEditorialTransport } from "../editorial-transport";

import { ContentEditorialTransportProvider } from "../editorial-transport";
import { SchedulePanel } from "./schedule-panel";

it("keeps the form and offers a retry when the schedules could not be read", async () => {
  let answer: (result: ContentScheduleListResult) => void = () => {};
  const listSchedules = vi
    .fn<ContentEditorialTransport["listSchedules"]>()
    .mockResolvedValueOnce({ edges: [], error: "", hasCronAdapter: true })
    .mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
  render(
    <QueryClientProvider client={createVitNodeQueryClient()}>
      <ContentEditorialTransportProvider
        value={{ listSchedules } as unknown as ContentEditorialTransport}
      >
        <SchedulePanel
          contentTypeId="test.note"
          id={7}
          singular="Note"
          title="A note"
        />
      </ContentEditorialTransportProvider>
    </QueryClientProvider>,
  );

  const retry = await screen.findByRole("button", {
    name: "core.global.errors.try_again",
  });
  const when = screen.getByLabelText("core.content.schedule.field.when");
  fireEvent.click(retry);
  await waitFor(() => {
    expect(listSchedules).toHaveBeenCalledTimes(2);
  });
  await act(async () => {});
  answer({ edges: [], hasCronAdapter: true });

  expect(await screen.findByText("core.content.schedule.empty")).toBeTruthy();
  expect(screen.getByLabelText("core.content.schedule.field.when")).toBe(when);
});
