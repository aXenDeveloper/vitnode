import { renderHook } from "@testing-library/react";
import { IntlProvider } from "use-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { START } from "@/tests/browser";

import { useChatsErrorText } from "./error-text";
import { ChatsRequestError } from "./transport";

const messages = {
  "@vitnode/chats": {
    errors: {
      daily_limit: "limit {limit}",
      daily_limit_until: "limit {limit} until {time}",
      group_full: "full",
      unknown: "unknown",
    },
  },
};
const textOf = (error: unknown) =>
  renderHook(useChatsErrorText, {
    wrapper: ({ children }) => (
      <IntlProvider locale="en" messages={messages} timeZone="UTC">
        {children}
      </IntlProvider>
    ),
  }).result.current(error);

beforeEach(() => {
  vi.useFakeTimers({ now: START });
});

afterEach(() => {
  vi.useRealTimers();
});

it.each([
  ["2026-03-10T12:30:00Z", /^limit 5 until 12:30\sPM$/],
  // The hour alone would read as today.
  ["2026-03-11T11:30:00Z", /^limit 5 until Mar 11, 11:30\sAM$/],
])("says when a limit that ends at %s ends", (retryAt, text) => {
  const error = new ChatsRequestError(429, {
    code: "daily_limit",
    limit: 5,
    retryAt,
  });

  expect(textOf(error)).toMatch(text);
});

it("names the refusal without a time when there is none to name", () => {
  expect(
    textOf(new ChatsRequestError(429, { code: "daily_limit", limit: 5 })),
  ).toBe("limit 5");
  expect(
    textOf(
      new ChatsRequestError(409, {
        code: "group_full",
        retryAt: START.toISOString(),
      }),
    ),
  ).toBe("full");
});

it.each([
  ["a server that was not reached", new ChatsRequestError(0)],
  ["any other failure", new Error("secret detail")],
])("stays general about %s", (_what, error) => {
  expect(textOf(error)).toBe("unknown");
});
