import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { IntlProvider } from "use-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Active, LearnerState } from "@/contracts";

import { estimateDeadline } from "@/clock";
import en from "@/locales/en.json";

import type { Unit } from "./curriculum";
import type { Dispatch } from "./shell";

import { Assessment } from "./assessment";

const unit: Unit = {
  type: "training",
  id: "timed",
  title: "Percent",
  required: true,
  done: false,
  locked: false,
  count: 2,
  pass: 50,
  points: 2,
  times: [5, 5],
  seconds: 10,
  maxAttempts: 0,
  blocks: [],
  practice: [],
  answered: [],
};
const now = "2026-01-01T10:00:00.000Z";
const active: Active = {
  id: 7,
  index: 0,
  revision: 2,
  answers: { q1: [] },
  waiting: false,
  deadline: "2026-01-01T10:00:05.000Z",
  questions: [
    {
      id: "q1",
      prompt: "25% of 80?",
      type: "single",
      skill: "Percent",
      unit: "",
      options: ["20", "40"],
      hints: [],
    },
  ],
};
let container: HTMLElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "performance",
    ],
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const mount = async (
  attempt: Active | undefined,
  changes: Partial<LearnerState> = {},
  item = unit,
) => {
  const data: LearnerState = { courses: [], now, active: attempt, ...changes };
  const send = vi.fn<Dispatch>().mockResolvedValue(data);
  await act(async () =>
    root.render(
      <IntlProvider locale="en" messages={en} onError={() => undefined}>
        <Assessment
          data={data}
          send={send}
          courseId={3}
          item={item}
          busy={false}
        />
      </IntlProvider>,
    ),
  );
  return send;
};
const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

it("requests the server's decision once at the deadline without polling every second", async () => {
  const send = await mount(active);
  await advance(4999);
  expect(send).not.toHaveBeenCalled();
  await advance(1);
  await advance(1);
  expect(send).toHaveBeenCalledExactlyOnceWith({
    type: "view",
    courseId: 3,
    itemId: "timed",
  });
});

it("never opens the next question or starts its clock until the member asks", async () => {
  const send = await mount({ ...active, waiting: true, deadline: null });
  await advance(60000);
  expect(send).not.toHaveBeenCalled();
  expect(container.querySelector("input")).toBeNull();
  await act(async () => container.querySelector("button")?.click());
  expect(send).toHaveBeenCalledExactlyOnceWith({
    type: "next",
    courseId: 3,
    itemId: "timed",
    attemptId: 7,
    revision: 2,
  });
});

it("autosaves a single selection without locking it and reports a stale server response", async () => {
  const send = await mount(active);
  await act(async () => container.querySelector("input")?.click());
  await advance(1);
  expect(send).toHaveBeenCalledExactlyOnceWith({
    type: "save",
    courseId: 3,
    itemId: "timed",
    attemptId: 7,
    revision: 2,
    questionId: "q1",
    answer: ["20"],
    lock: false,
  });
  expect(container.querySelector("input")?.checked).toBe(false);
  expect(container.textContent).toContain(en["@vitnode/course"].learn.changed);
});

it("accounts for network transit and time spent waiting for the UI to mount", async () => {
  const localDeadline = estimateDeadline(
    "2026-01-01T10:00:05.000Z",
    now,
    0,
    2300,
    300,
  );
  expect(localDeadline).toBe(6300);
  await advance(3300);
  const send = await mount(active, { localDeadline });
  await advance(2999);
  expect(send).not.toHaveBeenCalled();
  await advance(1);
  await advance(1);
  expect(send).toHaveBeenCalledTimes(1);
});

it("uses the complete attempt count and best score even when older answers are omitted", async () => {
  await mount(
    undefined,
    {
      attemptSummary: { count: 101, best: 2 },
      history: [
        {
          id: 101,
          itemId: unit.id,
          score: 1,
          max: 2,
          passed: true,
          title: unit.title,
          revision: 1,
          version: 1,
          finishedAt: now,
          results: [],
        },
      ],
    },
    { ...unit, maxAttempts: 101 },
  );
  expect(container.textContent).toContain("101/101");
  expect(container.textContent).toContain("Best result · 2/2");
  expect(container.textContent).not.toContain(
    en["@vitnode/course"].learn.repeat,
  );
});

it("coalesces repeated edits into the latest answer without consuming the submit quota", async () => {
  const send = await mount(active);
  send.mockImplementation(async action => ({
    courses: [],
    now,
    active: {
      ...active,
      answers: { q1: action.type === "save" ? action.answer : [] },
    },
  }));
  const choose = async (index: number) => {
    await act(async () => container.querySelectorAll("input")[index].click());
    await advance(300);
  };
  await choose(0);
  await choose(1);
  await choose(0);
  await choose(1);
  expect(send).toHaveBeenCalledTimes(1);
  await advance(301);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: "save", answer: ["40"] }),
  );
});
