import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Translation } from "@/contract/ai";
import type { Capabilities } from "@/contract/conversations";
import type { ChatMessage } from "@/contract/messages";
import type { TranslationMode } from "@/contract/values";

import {
  type ApiCall,
  body,
  CHAT,
  conversation,
  createBrowser,
  message,
  profile,
  refusal,
  settle,
  START,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { useMessageTranslations } from "./use-message-translations";

const TRANSLATE = `POST ai/${CHAT}/translate`;

interface Asked {
  force: boolean;
  messageIds: number[];
  targetLocale: string;
}
const asked = (calls: ApiCall[]) => calls.map(call => call.body as Asked);
const translated = (messageId: number, version = 1): Translation => ({
  body: body("translated"),
  messageId,
  sourceLocale: "de",
  status: "translated",
  targetLocale: "pl",
  version,
});
const translateAll = (call: ApiCall) => ({
  translations: (call.body as Asked).messageIds.map(id => translated(id)),
});

const open = (translationMode: TranslationMode, canTranslate = true) => {
  const { wrapper } = createBrowser();

  return renderHook(
    () =>
      useMessageTranslations({
        conversation: conversation({
          capabilities: { canTranslate },
          viewer: { translationMode },
        }),
        profile: profile({ preferences: { translateTo: "pl" } }),
        viewerId: VIEWER,
      }),
    { wrapper },
  );
};
/** Scrolls to these messages and stays there. */
const rest = async (
  result: ReturnType<typeof open>["result"],
  messages: ChatMessage[],
) => {
  act(() => result.current.showing(messages));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(600);
  });
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each<[string, TranslationMode, boolean]>([
  ["manual", "manual", true],
  ["off", "off", true],
  ["automatic without everyone's consent", "auto", false],
])(
  "sends nothing by itself when translation is %s",
  async (_what, mode, can) => {
    const calls = stubApi({ [TRANSLATE]: translateAll });
    const { result } = open(mode, can);

    await rest(result, [message(1)]);

    expect(calls).toEqual([]);
  },
);

it("translates once what stays on screen and may be translated", async () => {
  const calls = stubApi({ [TRANSLATE]: translateAll });
  const { result } = open("auto");
  // Only passed by.
  act(() => result.current.showing([message(1)]));

  const visible = [
    message(2, { senderId: VIEWER }),
    message(3, { isIgnored: true }),
    message(4, { body: null, isDeleted: true }),
    message(5),
    message(6),
  ];
  await rest(result, visible);
  await rest(result, visible);

  expect(asked(calls)).toEqual([
    { force: false, messageIds: [105, 106], targetLocale: "pl" },
  ]);
  expect(result.current.entries[105]).toMatchObject({ status: "translated" });
});

it("translates an edited message again", async () => {
  const calls = stubApi({ [TRANSLATE]: translateAll });
  const { result } = open("auto");
  await rest(result, [message(5)]);

  await rest(result, [message(5, { body: body("new"), version: 2 })]);

  expect(asked(calls).map(call => call.messageIds)).toEqual([[105], [105]]);
});

it("rests after a refusal until the time it names, without marking messages", async () => {
  const retryAt = new Date(START.getTime() + 120_000).toISOString();
  let isLimited = true;
  const calls = stubApi({
    [TRANSLATE]: call =>
      isLimited
        ? refusal(429, { code: "ai_limit", retryAt })
        : translateAll(call),
  });
  const { result } = open("auto");
  await rest(result, [message(5)]);
  isLimited = false;

  await rest(result, [message(5), message(6)]);
  expect(calls).toHaveLength(1);
  expect(result.current.entries).toEqual({});

  vi.setSystemTime(new Date(START.getTime() + 121_000));
  await rest(result, [message(5), message(6)]);
  expect(asked(calls).at(-1)?.messageIds).toEqual([105, 106]);
});

it("translates on request what automatic translation skips, and says when it failed", async () => {
  let isDown = true;
  const calls = stubApi({
    [TRANSLATE]: call =>
      isDown ? refusal(503, { code: "ai_unavailable" }) : translateAll(call),
  });
  const { result } = open("manual");

  act(() => result.current.request(message(5)));
  await settle();
  expect(result.current.entries[105].status).toBe("failed");

  isDown = false;
  act(() => result.current.request(message(5)));
  await settle();
  expect(result.current.entries[105].status).toBe("translated");
  expect(asked(calls).every(call => call.force)).toBe(true);
});

it.each<[string, Partial<Capabilities>]>([
  ["translating is no longer allowed", { aiScope: null, canTranslate: false }],
  ["a member left and the rest still agree", { aiScope: "scope-2" }],
])("drops the translations on screen once %s", async (_, capabilities) => {
  stubApi({ [TRANSLATE]: translateAll });
  const { queryClient, wrapper } = createBrowser();
  const { rerender, result } = renderHook(
    (props: { capabilities: Partial<Capabilities> }) =>
      useMessageTranslations({
        conversation: conversation({
          capabilities: props.capabilities,
          viewer: { translationMode: "auto" },
        }),
        profile: profile({ preferences: { translateTo: "pl" } }),
        viewerId: VIEWER,
      }),
    { initialProps: { capabilities: {} }, wrapper },
  );
  await rest(result, [message(5)]);
  expect(result.current.entries[105]).toMatchObject({ status: "translated" });

  rerender({ capabilities });

  expect(result.current.entries).toEqual({});
  expect(JSON.stringify(queryClient.getQueriesData({}))).not.toContain(
    "translated",
  );
});
