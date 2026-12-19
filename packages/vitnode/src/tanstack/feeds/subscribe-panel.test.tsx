import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { configureIntl, resetIntlRuntime } from "../i18n/runtime";
import { ContentFeedSubscribePanel } from "./subscribe-panel";

const stubClipboard = (writeText?: (text: string) => Promise<void>) => {
  const spy = writeText ? vi.fn(writeText) : undefined;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: spy ? { writeText: spy } : undefined,
  });

  return spy;
};

const open = async () => {
  const triggerRef = { current: document.createElement("button") };
  render(
    <ContentFeedSubscribePanel
      feedKey="forum"
      id="feed"
      name="Espresso"
      onOpenChange={() => undefined}
      open
      scope={5}
      triggerRef={triggerRef}
    />,
  );
  // Let the popover move focus into itself, as it has long before anyone clicks.
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
};

const copy = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "core.feeds.copy" }));
    await Promise.resolve();
  });
};

describe("ContentFeedSubscribePanel", () => {
  beforeEach(() => {
    configureIntl({
      fetchMessages: async ({ locale }) =>
        await Promise.resolve({ locale, messages: {} }),
      i18n: {
        defaultLocale: "en",
        locales: [{ code: "en", name: "English" }],
      },
    });
  });

  afterEach(() => {
    resetIntlRuntime();
    stubClipboard();
  });

  it("shows the scope and the absolute RSS URL first, then Atom on request", async () => {
    await open();

    const input = screen.getByLabelText<HTMLInputElement>(
      "core.feeds.url_label",
    );
    expect(input.value).toMatch(/\/feeds\/forum\/5\.rss$/);

    fireEvent.click(screen.getByRole("button", { name: "core.feeds.atom" }));
    expect(input.value).toMatch(/\/feeds\/forum\/5\.atom$/);
  });

  it("copies the URL and says so", async () => {
    const writeText = stubClipboard(async () => undefined);
    await open();

    await copy();

    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(/\/feeds\/forum\/5\.rss$/),
    );
    expect(
      screen.getByRole("button", { name: "core.feeds.copied" }),
    ).toBeTruthy();
  });

  it.each([
    ["no clipboard at all", undefined],
    ["a refused write", async () => await Promise.reject(new Error("denied"))],
  ])("selects the URL to copy by hand with %s", async (_, writeText) => {
    stubClipboard(writeText);
    await open();

    await copy();

    const input = screen.getByLabelText<HTMLInputElement>(
      "core.feeds.url_label",
    );
    expect(document.activeElement).toBe(input);
    expect(input.selectionEnd - input.selectionStart).toBe(input.value.length);
    expect(screen.getByText("core.feeds.copy_failed")).toBeTruthy();
  });
});
