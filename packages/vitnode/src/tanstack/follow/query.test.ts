import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import type { ContentFollowState } from "./query";

import { ContentFollowRequestError, readContentFollowResponse } from "./query";

const respond = (status: number, body: unknown) => ({
  json: async () => await Promise.resolve(body),
  ok: status >= 200 && status < 300,
  status,
});

const STATE: ContentFollowState = {
  anonymous: false,
  availableDelivery: { emailModes: ["none", "daily"], inApp: true },
  delivery: { email: "daily", inApp: false },
  followerCount: 12,
  following: true,
};

describe("readContentFollowResponse", () => {
  it("returns the follow state of an accepted answer", async () => {
    await expect(
      readContentFollowResponse(respond(200, STATE)),
    ).resolves.toEqual(STATE);
  });

  it("throws ContentFollowRequestError with the refused status", async () => {
    const error = await readContentFollowResponse(respond(404, STATE)).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(ContentFollowRequestError);
    expect(error).toMatchObject({ status: 404 });
  });

  it("rejects an accepted answer that is not a follow state", async () => {
    await expect(
      readContentFollowResponse(
        respond(200, { ...STATE, delivery: { email: "hourly", inApp: true } }),
      ),
    ).rejects.toBeInstanceOf(ZodError);
  });
});
