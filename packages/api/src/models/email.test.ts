import type { Context } from "hono";

import { Hono } from "hono";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EmailModelSendArgs } from "./email";

import { EmailModel } from "./email";

describe("EmailModel.build", () => {
  it("passes the core config's email tailwindConfig to the template", async () => {
    const tailwindConfig = {
      theme: { extend: { colors: { brand: "#0f766e" } } },
    };
    const logo = { text: "VitNode" };
    const content = vi.fn<EmailModelSendArgs["content"]>(() =>
      createElement("p", null, "Hello"),
    );

    const app = new Hono();
    app.use(async (c, next) => {
      c.set("core", {
        email: { logo, tailwindConfig },
        metadata: { shortTitle: "VitNode", title: "VitNode" },
      } as unknown as Context["var"]["core"]);
      c.set("i18n", {
        getMessages: async () => await Promise.resolve({}),
        resolveSupportedLocale: () => "en",
      } as unknown as Context["var"]["i18n"]);
      await next();
    });
    app.get("/", async c => {
      const email = await new EmailModel(c).build({
        content,
        locale: "en",
        subject: "Hi",
        to: "user@example.com",
      });

      return c.json(email);
    });

    const res = await app.request("/");

    expect(res.status).toBe(200);
    expect(content).toHaveBeenCalledOnce();
    expect(content.mock.calls[0]?.[0].templateProps).toMatchObject({
      logo,
      tailwindConfig,
    });
  });
});

describe("sensitive email", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([true, false])(
    "keeps sensitive content out of the database with a queue key: %s",
    async configured => {
      vi.stubEnv(
        "VITNODE_EMAIL_QUEUE_KEY",
        configured ? "ab".repeat(32) : undefined,
      );
      const dispatch = vi.fn().mockResolvedValue({ id: 1 });
      const sendEmail = vi.fn().mockResolvedValue({});
      const app = new Hono();
      app.post("/", async c => {
        c.set("core", {
          email: { adapter: { sendEmail } },
          metadata: { shortTitle: "VitNode", title: "VitNode" },
        } as unknown as Context["var"]["core"]);
        c.set("queue", { dispatch } as unknown as Context["var"]["queue"]);
        c.set("i18n", {
          getMessages: vi.fn().mockResolvedValue({}),
          resolveSupportedLocale: () => "en",
        } as unknown as Context["var"]["i18n"]);
        await new EmailModel(c).send({
          sensitive: true,
          content: () => createElement("p", null, "private-reset-token"),
          locale: "en",
          subject: "Recovery",
          to: "user@example.org",
        });
        return c.body(null, 204);
      });
      const res = await app.request("/", { method: "POST" });
      expect(res.status).toBe(204);
      if (configured) {
        expect(sendEmail).not.toHaveBeenCalled();
        expect(dispatch.mock.calls[0][1]).toEqual({
          sealed: expect.any(String),
        });
        expect(JSON.stringify(dispatch.mock.calls[0][1])).not.toContain(
          "private-reset-token",
        );
      } else {
        expect(dispatch).not.toHaveBeenCalled();
        expect(sendEmail).toHaveBeenCalledWith(
          expect.objectContaining({
            text: expect.stringContaining("private-reset-token"),
          }),
        );
      }
    },
  );
});
