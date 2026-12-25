import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { profileQueryOptions, useViewerProfile } from "@/client/queries";
import {
  type ApiCall,
  createBrowser,
  profile,
  refusal,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { AiConsentSettings } from "./ai-consent";

const SAVE = "PATCH account/preferences";
const PRIVATE_AI = { privateAiEnabled: true };
const isOn = () =>
  // The dialog hides the page behind it from assistive technology.
  screen.getByRole("switch", { hidden: true }).getAttribute("aria-checked");

const Settings = () => {
  const { data } = useViewerProfile();

  return data ? <AiConsentSettings profile={data} /> : null;
};
const open = (change: Parameters<typeof profile>[0]) => {
  const { queryClient, wrapper } = createBrowser();
  queryClient.setQueryData(
    profileQueryOptions(VIEWER).queryKey,
    profile(change),
  );
  render(<Settings />, { wrapper });
};
const saved = (calls: ApiCall[]) =>
  calls.filter(call => call.route === SAVE).map(call => call.body);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("agrees to AI only after the member read what happens to their messages", async () => {
  const calls = stubApi({
    [SAVE]: profile({ preferences: { aiPrivate: true }, settings: PRIVATE_AI }),
  });
  open({ settings: PRIVATE_AI });

  fireEvent.click(screen.getByRole("switch"));
  const dialog = await screen.findByRole("dialog");
  expect(isOn()).toBe("false");
  expect(saved(calls)).toEqual([]);

  fireEvent.click(
    within(dialog).getByRole("button", { name: "Allow AI processing" }),
  );

  await waitFor(() => expect(saved(calls)).toEqual([{ aiPrivate: true }]));
  expect(isOn()).toBe("true");
});

it("withdraws in one step, and shows it is still on when that fails", async () => {
  const calls = stubApi({ [SAVE]: () => refusal(503, { code: "conflict" }) });
  open({ preferences: { aiPrivate: true }, settings: PRIVATE_AI });

  fireEvent.click(screen.getByRole("switch"));

  await waitFor(() => expect(saved(calls)).toEqual([{ aiPrivate: false }]));
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(isOn()).toBe("true"));
});

it.each([
  ["the site turned AI off", {}, 0],
  [
    "the global chat is off",
    { settings: { globalAiEnabled: true, globalEnabled: false } },
    0,
  ],
  [
    "the member may not read the global chat",
    {
      limits: { canReadGlobal: false },
      settings: { globalAiEnabled: true, globalEnabled: true },
    },
    0,
  ],
  [
    "both kinds of chats can use it",
    {
      settings: { ...PRIVATE_AI, globalAiEnabled: true, globalEnabled: true },
    },
    2,
  ],
])("asks for what applies when %s", (_when, change, count) => {
  stubApi({});
  open(change);

  expect(screen.queryAllByRole("switch")).toHaveLength(count);
});
