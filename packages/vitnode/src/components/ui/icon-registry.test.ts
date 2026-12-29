import { describe, expect, test, vi } from "vitest";

import { loadPhosphorIconCatalog } from "./icon-catalog";
import {
  loadPhosphorIcon,
  preloadAllPhosphorIcons,
  readPhosphorIcon,
  seedPhosphorIcons,
  subscribePhosphorIcons,
} from "./icon-registry";

describe("loadPhosphorIcon", () => {
  test("resolves icon data for a canonical name", async () => {
    const icon = await loadPhosphorIcon("house");

    expect(icon?.name).toBe("house");
    expect(icon?.node.length).toBeGreaterThan(0);
  });

  test("resolves an alias name", async () => {
    const [alias, canonical] = await Promise.all([
      loadPhosphorIcon("home"),
      loadPhosphorIcon("house"),
    ]);

    expect(alias?.node).toStrictEqual(canonical?.node);
  });

  test("returns undefined for an unknown name", async () => {
    await expect(loadPhosphorIcon("not-a-real-icon")).resolves.toBeUndefined();
  });

  test("returns a stable promise per name", () => {
    expect(loadPhosphorIcon("camera")).toBe(loadPhosphorIcon("camera"));
  });

  test("fills the synchronous cache and notifies subscribers", async () => {
    const listener = vi.fn();
    const unsubscribe = subscribePhosphorIcons(listener);

    expect(readPhosphorIcon("anchor")).toBeUndefined();

    await loadPhosphorIcon("anchor");

    expect(readPhosphorIcon("anchor")?.name).toBe("anchor");
    expect(listener).toHaveBeenCalled();

    unsubscribe();
  });

  test("remembers a miss so it is never fetched twice", async () => {
    await loadPhosphorIcon("not-a-real-icon");

    expect(readPhosphorIcon("not-a-real-icon")).toBeNull();
  });
});

describe("seedPhosphorIcons", () => {
  test("makes seeded icons readable synchronously", async () => {
    const house = await loadPhosphorIcon("house");

    if (!house) throw new Error("house must resolve");

    seedPhosphorIcons({ "seeded-house": house, "seeded-miss": null });

    expect(readPhosphorIcon("seeded-house")).toBe(house);
    expect(readPhosphorIcon("seeded-miss")).toBeNull();
    await expect(loadPhosphorIcon("seeded-house")).resolves.toBe(house);
  });
});

describe("preloadAllPhosphorIcons", () => {
  test("caches every name the picker offers and marks the rest as missing", async () => {
    await preloadAllPhosphorIcons();

    const { names } = await loadPhosphorIconCatalog();
    const cold = names.filter(name => !readPhosphorIcon(name));

    expect(cold).toStrictEqual([]);
    expect(readPhosphorIcon("definitely-not-an-icon")).toBeNull();
  });
});
