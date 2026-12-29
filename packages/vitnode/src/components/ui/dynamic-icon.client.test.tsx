import { act, render, waitFor } from "@testing-library/react";
import React from "react";
import { renderToString } from "react-dom/server";
import { expect, test, vi } from "vitest";

import { DynamicIcon } from "./dynamic-icon";
import {
  createPhosphorIconCollector,
  PhosphorIconCollectorContext,
  seedPhosphorIcons,
} from "./icon-registry";
import { load } from "./icon-source";

const loadHouse = async () => {
  const icon = await load("house");
  if (!icon) throw new Error("house must resolve");
  return icon;
};

test("shows the placeholder, then swaps in the icon once it loads", async () => {
  const { container } = render(
    <DynamicIcon className="size-5" name="camera" />,
  );

  expect(container.querySelector("svg")).toBeNull();
  expect(container.querySelector("span.size-5")).not.toBeNull();

  await act(async () => vi.dynamicImportSettled());

  expect(container.querySelector("svg.phosphor-camera")).not.toBeNull();
  expect(container.querySelector("span.size-5")).toBeNull();
});

test("renders a seeded icon synchronously on the first paint", async () => {
  const house = await loadHouse();
  seedPhosphorIcons({ "seeded-icon": { ...house, name: "seeded-icon" } });

  const { container } = render(<DynamicIcon name="seeded-icon" />);

  expect(container.querySelector("svg.phosphor-seeded-icon")).not.toBeNull();
});

test("hydrates the server SVG for a legacy ID without replacing it", async () => {
  const icon = (collector = createPhosphorIconCollector()) => (
    <PhosphorIconCollectorContext.Provider value={collector}>
      <DynamicIcon name="home" />
    </PhosphorIconCollectorContext.Provider>
  );
  const server = createPhosphorIconCollector();
  const container = document.createElement("div");
  seedPhosphorIcons({ home: await loadHouse() });
  container.innerHTML = renderToString(icon(server));
  const svg = container.querySelector("svg.phosphor-house");
  expect(svg).not.toBeNull();

  seedPhosphorIcons(structuredClone(server.snapshot()));
  render(icon(), { container, hydrate: true });
  expect(container.querySelector("svg")).toBe(svg);
});

test("removes the placeholder once an unknown icon resolves to nothing", async () => {
  const { container } = render(
    <DynamicIcon fallback={<span id="fallback" />} name="not-a-real-icon" />,
  );

  expect(container.querySelector("#fallback")).not.toBeNull();

  await waitFor(() => {
    expect(container.querySelector("#fallback")).toBeNull();
  });

  expect(container.innerHTML).toBe("");
});
