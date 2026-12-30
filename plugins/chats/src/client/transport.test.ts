import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { manifest } from "@/manifest.gen";
import { body, refusal, stubApi } from "@/tests/browser";

import { getInbox } from "./api";
import { answerOf, ChatsRequestError, isGone, chatsCall } from "./transport";

const send = async (signal?: AbortSignal) =>
  await answerOf(
    fetcher({
      ...chatsCall(signal),
      args: {
        body: { body: body("secret text"), clientId: "client-1" },
        params: { conversationId: 10 },
      },
      method: "post",
      module: "messages",
      path: "/{conversationId}",
      plugin: manifest.id,
    }),
  );
const ROUTE = "POST messages/10";
const failureOf = async (attempt: Promise<unknown>) =>
  await attempt.then(
    () => {
      throw new Error("The request went through.");
    },
    (error: unknown) => error,
  );

beforeEach(() => {
  // The core fetcher logs what an API refused.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the code, limit and time of a refusal", async () => {
  const retryAt = "2026-03-10T12:05:00.000Z";
  stubApi({
    [ROUTE]: () => refusal(429, { code: "daily_limit", limit: 5, retryAt }),
  });

  expect(await failureOf(send())).toMatchObject({
    code: "daily_limit",
    limit: 5,
    retryAt: new Date(retryAt),
    status: 429,
  });
});

it.each([
  ["a code this version does not know", refusal(403, { code: "blocked_by_7" })],
  ["a page of a proxy", new Response("<h1>Bad gateway</h1>", { status: 502 })],
])("names no reason for %s", async (_what, response) => {
  stubApi({ [ROUTE]: () => response });

  expect(await failureOf(send())).toMatchObject({
    code: null,
    status: response.status,
  });
});

it("puts nothing the member wrote or the server answered into the error", async () => {
  stubApi({
    [ROUTE]: () =>
      Response.json(
        { code: "blocked_words", message: "secret answer" },
        { status: 400 },
      ),
  });

  const error = await failureOf(send());

  expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain("secret");
});

it.each([
  [
    "a lost connection",
    () => {
      throw new TypeError("secret host");
    },
  ],
  [
    "a crash of the server",
    () => new Response("secret trace", { status: 500 }),
  ],
])("reads %s as a server that was not reached", async (_what, answer) => {
  stubApi({ [ROUTE]: answer });

  const error = await failureOf(send());

  expect(error).toMatchObject({ code: null, status: 0 });
  expect(String(error)).not.toContain("secret");
  expect(isGone(error)).toBe(false);
});

it("passes on that a request was aborted", async () => {
  stubApi({ [ROUTE]: {} });
  const aborter = new AbortController();
  aborter.abort();

  const error = await failureOf(send(aborter.signal));

  expect(error).not.toBeInstanceOf(ChatsRequestError);
  expect(error).toMatchObject({ name: "AbortError" });
});

it("leaves empty filters out of the address", async () => {
  const calls = stubApi({ "GET inbox": {} });

  await getInbox({ cursor: null, filter: "all", search: "" });

  expect(calls[0].query).toEqual({ filter: "all" });
});

it("leaves telling the member about a limit to the screen that ran into it", async () => {
  const dispatchEvent = vi.fn<() => void>();
  vi.stubGlobal("window", { dispatchEvent });
  stubApi({ [ROUTE]: () => refusal(429, { code: "rate_limited" }) });

  await failureOf(send());

  expect(dispatchEvent).not.toHaveBeenCalled();
});
