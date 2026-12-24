import { describe, expect, it } from "vitest";

import { socketUserIdFromSession } from "./session";

describe("socketUserIdFromSession", () => {
  it("reports the signed-in visitor", () => {
    expect(socketUserIdFromSession({ user: { id: 42 } })).toBe(42);
  });

  it("reports a guest as null, not as unknown", () => {
    // The API answered. `null` is a fact, and it is what makes a sign-out a
    // transition the socket follows.
    expect(socketUserIdFromSession({ user: null })).toBeNull();
  });

  it("reports an unread session as unknown, not as a guest", () => {
    // Answering `null` would invent a guest, and on the client this is the
    // first value of every page load.
    expect(socketUserIdFromSession(undefined)).toBeUndefined();
  });
});
