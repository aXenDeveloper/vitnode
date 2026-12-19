// @vitest-environment node
import React from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeAll, expect, test } from "vitest";

import { HouseIcon } from "@phosphor-icons/react/ssr";

import { DynamicIcon } from "./dynamic-icon";
import {
  createPhosphorIconCollector,
  loadPhosphorIcon,
  PhosphorIconCollectorContext,
} from "./icon-registry";

const renderToHtml = async (node: React.ReactElement) => {
  const stream = await renderToReadableStream(node);
  await stream.allReady;

  return new Response(stream).text();
};

beforeAll(async () => {
  await Promise.all([
    loadPhosphorIcon("house"),
    loadPhosphorIcon("home"),
    loadPhosphorIcon("not-a-real-icon"),
  ]);
});

test("renders static Duotone icons without context and respects accessible labels", async () => {
  const html = await renderToHtml(
    <HouseIcon weight="duotone" aria-label="Home" size={18} />,
  );

  expect(html).toContain('aria-label="Home"');
  expect(html).not.toContain("aria-hidden");
  expect(html).toContain('width="18"');
  expect(html).toContain('height="18"');
  expect(html).toContain('opacity="0.2"');
});

test("renders the icon into the server-rendered shell without Suspense", async () => {
  const html = await renderToHtml(
    <PhosphorIconCollectorContext.Provider
      value={createPhosphorIconCollector()}
    >
      <DynamicIcon
        className="size-4"
        fallback={<span id="fallback" />}
        name="house"
      />
    </PhosphorIconCollectorContext.Provider>,
  );

  expect(html).toContain("phosphor-house");
  expect(html).toContain("size-4");
  expect(html).toContain('viewBox="0 0 256 256"');
  expect(html).toContain('opacity="0.2"');
  expect(html).toContain('aria-hidden="true"');
  expect(html).not.toContain('id="fallback"');
  expect(html).not.toContain("<!--$");
});

test("hands every rendered icon to the collector", async () => {
  const collector = createPhosphorIconCollector();

  await renderToHtml(
    <PhosphorIconCollectorContext.Provider value={collector}>
      <DynamicIcon name="house" />
      <DynamicIcon name="home" />
      <DynamicIcon name="not-a-real-icon" />
    </PhosphorIconCollectorContext.Provider>,
  );

  const snapshot = collector.snapshot();

  expect(snapshot.home).toBe(snapshot.house);
  expect(snapshot.house?.name).toBe("house");
  expect(snapshot.house?.node.length).toBeGreaterThan(0);
  expect(snapshot["not-a-real-icon"]).toBeNull();
});

test("renders the fallback when no collector can carry the icon to the client", async () => {
  const html = await renderToHtml(
    <DynamicIcon fallback={<span id="fallback" />} name="house" />,
  );

  expect(html).toContain('id="fallback"');
  expect(html).not.toContain("<svg");
});

test("renders nothing for an unknown icon", async () => {
  const html = await renderToHtml(
    <PhosphorIconCollectorContext.Provider
      value={createPhosphorIconCollector()}
    >
      <DynamicIcon name="not-a-real-icon" />
    </PhosphorIconCollectorContext.Provider>,
  );

  expect(html).toBe("");
});

test("renders `missing` for an unknown icon", async () => {
  const html = await renderToHtml(
    <PhosphorIconCollectorContext.Provider
      value={createPhosphorIconCollector()}
    >
      <DynamicIcon
        fallback={<span id="fallback" />}
        missing={<span id="missing" />}
        name="not-a-real-icon"
      />
    </PhosphorIconCollectorContext.Provider>,
  );

  expect(html).toBe('<span id="missing"></span>');
});
