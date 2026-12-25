import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { ChatMessage } from "@/contract/messages";

import { body, createBrowser, message, VIEWER } from "@/tests/browser";

import type { TranslationEntry } from "./translations";

import { TranslatedBody } from "./translated-body";
import { TranslationsProvider } from "./translations";

const ORIGINAL = body("Guten Morgen");
const entry = (change: Partial<TranslationEntry> = {}): TranslationEntry => ({
  body: body("Good morning"),
  sourceLocale: "de",
  status: "translated",
  version: 1,
  ...change,
});

const show = (
  translation: TranslationEntry,
  { shown = message(1, { body: ORIGINAL }), showsBoth = false } = {},
) => {
  const request = vi.fn<(item: ChatMessage) => void>();
  render(
    <TranslationsProvider
      value={{ entries: { [shown.id]: translation }, request, showsBoth }}
    >
      <TranslatedBody message={shown} people={{}} viewerId={VIEWER} />
    </TranslationsProvider>,
    { wrapper: createBrowser().wrapper },
  );

  return request;
};
const visible = () =>
  ["Guten Morgen", "Good morning"].filter(text => screen.queryByText(text));

afterEach(cleanup);

it("names the language and switches to the original and back", () => {
  show(entry());
  expect(visible()).toEqual(["Good morning"]);
  expect(screen.getByText(/German/)).toBeTruthy();

  fireEvent.click(screen.getByRole("button"));
  expect(visible()).toEqual(["Guten Morgen"]);

  fireEvent.click(screen.getByRole("button"));
  expect(visible()).toEqual(["Good morning"]);
});

it("shows both for a member who asked for that", () => {
  show(entry(), { showsBoth: true });

  expect(visible()).toEqual(["Guten Morgen", "Good morning"]);
});

it("shows the original once the message was edited after its translation", () => {
  show(entry(), { shown: message(1, { body: ORIGINAL, version: 2 }) });

  expect(visible()).toEqual(["Guten Morgen"]);
});

it("keeps the original and offers another try when it failed", () => {
  const request = show(entry({ body: null, status: "failed" }));
  expect(visible()).toEqual(["Guten Morgen"]);

  fireEvent.click(screen.getByRole("button"));

  expect(request).toHaveBeenCalledOnce();
});
