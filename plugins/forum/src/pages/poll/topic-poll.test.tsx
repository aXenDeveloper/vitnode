import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { setSessionData } from "@vitnode/core/tanstack/auth";
import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type {
  ForumPollDescriptor,
  ForumPollState,
  ForumPollViewer,
} from "@/polls/read-contract";

import en from "@/locales/en.json";
import { forumPollSettingsOf } from "@/polls/forum-settings";

import { useTopicEditPoll } from "../topic-edit-poll";
import { HiddenTopicPoll } from "./hidden-topic-poll";
import { pollViewerQueryOptions } from "./poll-queries";
import TopicPoll from "./topic-poll";

const TOPIC_ID = 7;
const AUTHOR_ID = 8;

const poll: ForumPollDescriptor = {
  allowVoteChange: false,
  closedAt: null,
  closesAt: null,
  id: 1,
  locked: false,
  maxChoices: 1,
  mode: "single",
  options: [
    { id: 11, label: "Light roast" },
    { id: 12, label: "Dark roast" },
  ],
  question: "Which roast?",
  results: "after_vote",
  topicId: TOPIC_ID,
  version: 1,
};

const viewer: ForumPollViewer = {
  ballot: null,
  canClose: false,
  canEdit: false,
  canModerate: false,
  canReviewProposal: false,
  canVote: true,
  held: false,
  proposal: null,
  results: null,
  resultsHiddenUntil: "vote",
  suppressed: false,
  voteBlock: null,
};

let root: Root;
let container: HTMLElement;

/** Renders with a signed-in member. */
const mount = async (
  children: React.ReactNode,
  {
    state,
    user = { id: AUTHOR_ID, isModerator: false },
  }: {
    state?: ForumPollState;
    user?: null | { id: number; isModerator: boolean };
  } = {},
) => {
  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnMount: false, retry: false } },
  });
  setSessionData(client, { user } as Parameters<typeof setSessionData>[1]);
  const { queryKey } = pollViewerQueryOptions(TOPIC_ID, user?.id ?? null);
  if (state) client.setQueryData(queryKey, state);
  root.render(
    <IntlProvider locale="en" messages={en} onError={() => undefined}>
      <QueryClientProvider client={client}>
        <React.Suspense>{children}</React.Suspense>
      </QueryClientProvider>
    </IntlProvider>,
  );
  await vi.waitFor(() => {
    expect(container.childNodes.length).toBeGreaterThan(0);
  });

  return { client, queryKey };
};

const button = (name: string) => {
  const match = [...container.querySelectorAll("button")].find(
    element => element.textContent.trim() === name,
  );
  if (!match) throw new Error(`No “${name}” button.`);

  return match;
};

beforeEach(() => {
  // Every request fails, also while an API runs on this machine.
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed")),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      disconnect = () => undefined;
      observe = () => undefined;
      unobserve = () => undefined;
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  root.unmount();
  container.remove();
  vi.unstubAllGlobals();
});

it("votes without submitting the form around the poll", async () => {
  const onSubmit = vi.fn((event: React.SubmitEvent) => {
    event.preventDefault();
  });
  const { client } = await mount(
    <form onSubmit={onSubmit}>
      <TopicPoll initial={null} topicId={TOPIC_ID} />
    </form>,
    { state: { poll, viewer } },
  );

  await vi.waitFor(() => {
    container.querySelector<HTMLElement>('[role="radio"], input')?.click();
    expect(button("Vote").disabled).toBe(false);
  });
  button("Vote").click();

  await vi.waitFor(() => {
    expect(client.getMutationCache().getAll()).toHaveLength(1);
  });
  expect(onSubmit).not.toHaveBeenCalled();
});

it("reports a poll that could not load, but not a topic without one", async () => {
  const { client, queryKey } = await mount(
    <main>
      <TopicPoll initial={null} topicId={TOPIC_ID} />
    </main>,
  );
  await vi.waitFor(() => {
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });
  expect(button("Try again")).toBeDefined();

  client.setQueryData(queryKey, { poll: null, viewer: null });

  await vi.waitFor(() => {
    expect(container.textContent).toBe("");
  });
});

const hiddenPoll = (
  <main>
    <HiddenTopicPoll
      allowResultsBeforeVote
      authorId={AUTHOR_ID}
      topicId={TOPIC_ID}
    />
  </main>
);

it.each([
  ["not a guest", null, false],
  ["not another member", { id: 9, isModerator: false }, false],
  ["the author", { id: AUTHOR_ID, isModerator: false }, true],
  ["a moderator", { id: 9, isModerator: true }, true],
])("asks for a hidden poll for %s", async (_, user, asks) => {
  const { client, queryKey } = await mount(hiddenPoll, { user });

  await vi.waitFor(() => {
    expect(client.getQueryState(queryKey)).toMatchObject({
      errorUpdateCount: asks ? 1 : 0,
      fetchStatus: "idle",
    });
  });
  expect(container.textContent).toBe("");
});

it("gives the author a hidden poll back on the topic page", async () => {
  await mount(hiddenPoll, {
    state: { poll, viewer: { ...viewer, canEdit: true, held: true } },
  });

  await vi.waitFor(() => {
    expect(container.textContent).toContain("The poll is hidden");
  });
});

it("tells the author on the edit page why the poll is hidden, and reports a failed save", async () => {
  let edit: ReturnType<typeof useTopicEditPoll> | undefined;
  const EditPoll = () => {
    edit = useTopicEditPoll({
      settings: forumPollSettingsOf(undefined),
      topicId: TOPIC_ID,
    });

    return edit.section;
  };
  await mount(<EditPoll />, {
    state: { poll, viewer: { ...viewer, canEdit: true, held: true } },
  });
  expect(container.textContent).toContain("The poll is hidden");

  button("Remove poll").click();
  await vi.waitFor(() => {
    expect(edit?.changed).toBe(true);
  });

  await expect(edit?.save()).resolves.toBe("failed");
});

it("keeps answers separate and waits for every question", async () => {
  const second = {
    question: "How do you brew it?",
    options: [
      { id: 31, label: "Espresso" },
      { id: 32, label: "Pour over" },
    ],
    mode: "multiple" as const,
    maxChoices: 2,
  };
  const { client, queryKey } = await mount(
    <TopicPoll initial={null} topicId={TOPIC_ID} />,
    {
      state: { poll: { ...poll, additionalQuestions: [second] }, viewer },
    },
  );
  await vi.waitFor(() =>
    expect(container.querySelectorAll("fieldset")).toHaveLength(2),
  );
  container.querySelector<HTMLElement>('[role="radio"]')?.click();
  await vi.waitFor(() =>
    expect(
      container.querySelector('[role="radio"][aria-checked="true"]'),
    ).toBeTruthy(),
  );
  expect(button("Vote").disabled).toBe(true);
  container.querySelector<HTMLElement>('[role="checkbox"]')?.click();
  await vi.waitFor(() => expect(button("Vote").disabled).toBe(false));
  expect(
    container.querySelector('[role="radio"][aria-checked="true"]'),
  ).toBeTruthy();

  // The author removes the second question while this ballot is open.
  client.setQueryData(queryKey, { poll: { ...poll, version: 2 }, viewer });
  await vi.waitFor(() => {
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
    expect(button("Vote").disabled).toBe(false);
  });
});
