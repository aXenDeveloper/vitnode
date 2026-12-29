// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import { Form } from "@vitnode/core/components/ui/form";
import React from "react";
import { createRoot } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { expect, it, vi } from "vitest";

import en from "@/locales/en.json";

import type { Forum } from "./forum-data";
import type { PollDraft } from "./poll/poll-draft";

import { emptyPollDraft } from "./poll/poll-draft";
import { NewTopicPollSection } from "./topic-new-poll";

const forums = [
  { id: 1, metadata: {} },
  { id: 2, metadata: { polls: false } },
] as unknown as Forum[];

const Composer = () => {
  const form = useForm({ defaultValues: { forum: "2" } });
  const [poll, setPoll] = React.useState<null | PollDraft>(emptyPollDraft);
  const frameRef = React.useRef<HTMLDivElement>(null);

  return (
    <Form form={form}>
      <button
        onClick={() => {
          form.setFieldValue("forum", "1");
        }}
        type="button"
      >
        Pick a forum with polls
      </button>
      <NewTopicPollSection
        canCreate
        errors={{}}
        forums={forums}
        frameRef={frameRef}
        onChange={setPoll}
        onRemove={() => {
          setPoll(null);
        }}
        poll={poll}
      />
    </Form>
  );
};

it("leaves focus on the forum picker when Add poll comes back", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const button = (name: string) =>
    [...container.querySelectorAll("button")].find(
      element => element.textContent.trim() === name,
    );
  root.render(
    <IntlProvider locale="en" messages={en}>
      <Composer />
    </IntlProvider>,
  );

  await vi.waitFor(() => {
    expect(button("Remove poll")).toBeDefined();
  });
  button("Remove poll")?.click();
  await vi.waitFor(() => {
    expect(button("Remove poll")).toBeUndefined();
  });

  const picker = button("Pick a forum with polls");
  picker?.focus();
  picker?.click();
  await vi.waitFor(() => {
    expect(button("Add poll")).toBeDefined();
  });

  expect(document.activeElement).toBe(picker);
  root.unmount();
  container.remove();
});
