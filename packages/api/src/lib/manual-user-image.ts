import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { SsoConnectionModel } from "@/models/sso-connection";

import { setUserImage } from "./user-images";

// Caller checks the target and role policy before any source is changed.
export const uploadManualUserImage = async (
  c: Context<EnvVitNode>,
  input: Parameters<typeof setUserImage>[1],
) => {
  if (input.kind === "avatar") {
    await new SsoConnectionModel(c).clearSourcesAfterManualEdit({
      fields: ["avatar"],
      userId: input.userId,
    });
  }

  try {
    const stored = await setUserImage(c, input);

    return c.json({ url: stored.url }, 200);
  } catch (error) {
    if (error instanceof HTTPException && error.status === 400) {
      return c.json({ error: error.message }, 400);
    }

    throw error;
  }
};
