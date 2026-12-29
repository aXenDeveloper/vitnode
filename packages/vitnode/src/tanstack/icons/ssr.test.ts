import type { AnyRouter } from "@tanstack/react-router";

import { describe, expect, test, vi } from "vitest";

import {
  loadPhosphorIcon,
  readPhosphorIcon,
} from "@/components/ui/icon-registry";

import { phosphorIconCollectorOf, setupPhosphorIconSsr } from "./ssr";

const serverRouter = () => {
  const renderFinished: (() => void)[] = [];
  const router = {
    isServer: true,
    options: { dehydrate: () => ({ docsPagePath: "/docs" }) },
    serverSsr: {
      onCleanup: () => undefined,
      onRenderFinished: (listener: () => void) => {
        renderFinished.push(listener);
      },
    },
  };

  return {
    finishRender: () => {
      for (const listener of renderFinished) listener();
    },
    router: router as unknown as AnyRouter,
  };
};

describe("setupPhosphorIconSsr on the server", () => {
  test("warms every icon before the render and ships the rendered ones after it", async () => {
    const { finishRender, router } = serverRouter();

    setupPhosphorIconSsr({ router });

    const collector = phosphorIconCollectorOf(router);

    if (!collector) throw new Error("the router must own a collector");

    const dehydrated = (await router.options.dehydrate?.()) as {
      docsPagePath: string;
      phosphorIcons: Promise<Record<string, unknown>>;
    };

    expect(dehydrated.docsPagePath).toBe("/docs");
    expect(readPhosphorIcon("house")?.name).toBe("house");

    const house = readPhosphorIcon("house");

    if (!house) throw new Error("house must be warm");

    collector.collect("house", house);
    collector.collect("nope", null);

    let settled = false;
    void dehydrated.phosphorIcons.then(() => {
      settled = true;
    });

    await Promise.resolve();
    expect(settled).toBe(false);

    finishRender();

    await expect(dehydrated.phosphorIcons).resolves.toStrictEqual({
      house,
      nope: null,
    });
  });

  test("resolves right away when no SSR stream is attached", async () => {
    const router = {
      isServer: true,
      options: {},
    } as unknown as AnyRouter;

    setupPhosphorIconSsr({ router });

    const dehydrated = (await router.options.dehydrate?.()) as {
      phosphorIcons: Promise<Record<string, unknown>>;
    };

    await expect(dehydrated.phosphorIcons).resolves.toStrictEqual({});
  });
});

describe("setupPhosphorIconSsr in the browser", () => {
  test("seeds the cache from the dehydrated icons before hydration continues", async () => {
    const hydrate = vi.fn();
    const router = {
      isServer: false,
      options: { hydrate },
    } as unknown as AnyRouter;

    setupPhosphorIconSsr({ router });

    const camera = await loadPhosphorIcon("camera");

    if (!camera) throw new Error("camera must resolve");

    const payload = {
      phosphorIcons: Promise.resolve({
        "client-only": { ...camera, name: "client-only" },
        missing: null,
      }),
    };

    await router.options.hydrate?.(payload);

    expect(hydrate).toHaveBeenCalledWith(payload);
    expect(readPhosphorIcon("client-only")?.name).toBe("client-only");
    expect(readPhosphorIcon("missing")).toBeNull();
    expect(phosphorIconCollectorOf(router)).toBeDefined();
  });

  test("tolerates a payload without icons", async () => {
    const router = {
      isServer: false,
      options: {},
    } as unknown as AnyRouter;

    setupPhosphorIconSsr({ router });

    await expect(router.options.hydrate?.(undefined)).resolves.toBeUndefined();
  });
});
