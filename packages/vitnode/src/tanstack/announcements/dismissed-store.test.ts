import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sessionStore = () => {
  const values = new Map<string, string>();

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
};

describe("guest dismissals", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("window", { sessionStorage: sessionStore() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("remembers the dismissed revision for the session and notifies", async () => {
    const store = await import("./dismissed-store");
    const listener = vi.fn();
    store.subscribeGuestDismissals(listener);

    store.dismissForGuest(7, 2);

    expect(store.guestDismissalsSnapshot()).toEqual({ "7": 2 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the newest 50 so the session record stays bounded", async () => {
    const store = await import("./dismissed-store");
    for (let id = 1; id <= 60; id++) store.dismissForGuest(id, 1);

    const snapshot = store.guestDismissalsSnapshot();
    expect(Object.keys(snapshot)).toHaveLength(50);
    expect(snapshot["60"]).toBe(1);
    expect(snapshot["1"]).toBeUndefined();
  });

  it("renders nothing dismissed on the server", async () => {
    const store = await import("./dismissed-store");
    store.dismissForGuest(7, 1);

    expect(store.guestDismissalsServerSnapshot()).toEqual({});
  });
});
