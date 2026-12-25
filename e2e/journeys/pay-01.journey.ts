import type { Page } from "@playwright/test";

import { expect, journey, step } from "../fixtures/journey.ts";
import { type ApiClient, CORE } from "../fixtures/site.ts";

const SHOP = "/api/local-payments";
const WEBHOOKS = `${CORE}/payments/webhooks/local`;

interface Webhook {
  body: string;
  headers: Record<string, string>;
}

const rowOf = (page: Page, title: string) =>
  page.getByRole("main").getByRole("listitem").filter({ hasText: title });

/** Buys an item and answers the id of the checkout the browser is sent to. */
const buy = async (page: Page, title: string): Promise<string> => {
  await page.goto("/shop");
  await rowOf(page, title)
    .getByRole("button", { name: `Buy ${title}` })
    .click();
  await page.waitForURL(`**${SHOP}/checkouts/*`);

  return new URL(page.url()).pathname.split("/").at(-1) ?? "";
};

journey("PAY-01", async ({ site, visitor }) => {
  const mia = await site.register("Mia Member");
  const ben = await site.register("Ben Baker");
  const member = await visitor("member", { as: mia });
  // Stands for the provider's own servers: no session, only a signature.
  const provider = await site.guest();
  const webhookOf = async (checkout: string) =>
    provider.send<Webhook>("GET", `${SHOP}/checkouts/${checkout}/webhook`);
  const deliver = async ({ body, headers }: Webhook) => {
    const response = await provider.context.post(WEBHOOKS, {
      data: Buffer.from(body),
      headers,
    });

    return { answer: await response.json(), status: response.status() };
  };
  const itemOf = async (api: ApiClient, title: string) => {
    const items = await api.send<
      { attempts: string[]; paid: boolean; title: string }[]
    >("GET", `${SHOP}/purchases`);

    return items.find(item => item.title === title);
  };

  let sticker = "";
  await step("the way back from the provider proves nothing", async () => {
    sticker = await buy(member, "Sticker pack");
    await expect(member.getByText("Sticker pack: 500 usd")).toBeVisible();
    await member.getByRole("button", { name: "Pay" }).click();
    await member.waitForURL("**/shop");
    await expect(rowOf(member, "Sticker pack")).toContainText(
      "Waiting for payment",
    );

    // Nor does a webhook that somebody changed on its way.
    const { body, headers } = await webhookOf(sticker);
    const changed = body.replace('"amount":500', '"amount":1');
    expect(changed).not.toBe(body);
    expect(await deliver({ body: changed, headers })).toMatchObject({
      status: 400,
    });
    expect(await itemOf(mia.api, "Sticker pack")).toMatchObject({
      attempts: ["pending"],
      paid: false,
    });
  });

  await step("the signed webhook confirms the payment", async () => {
    expect(await deliver(await webhookOf(sticker))).toEqual({
      answer: { outcome: "processed" },
      status: 200,
    });
    await expect(rowOf(member, "Sticker pack")).toContainText("Paid");
  });

  await step("repeated, it changes nothing", async () => {
    for (const _ of ["second", "third"]) {
      expect(await deliver(await webhookOf(sticker))).toEqual({
        answer: { outcome: "duplicate" },
        status: 200,
      });
    }
    await member.reload();
    const row = rowOf(member, "Sticker pack");
    await expect(row).toContainText("Paid");
    await expect(row.getByRole("button")).toHaveCount(0);
    expect(
      await mia.api.status("POST", `${SHOP}/purchases/checkout`, {
        item: "sticker-pack",
      }),
      "nobody pays twice",
    ).toBe(409);
    expect(await itemOf(ben.api, "Sticker pack")).toMatchObject({
      attempts: [],
      paid: false,
    });
  });

  let poster = "";
  await step("a cancelled checkout is resumed, not doubled", async () => {
    poster = await buy(member, "Poster");
    await member.getByRole("link", { name: "Cancel" }).click();
    await member.waitForURL("**/shop");
    await expect(rowOf(member, "Poster")).toContainText("Waiting for payment");
    expect(await buy(member, "Poster")).toBe(poster);
    expect(await itemOf(mia.api, "Poster")).toMatchObject({
      attempts: ["pending"],
    });
  });

  await step("closed by the provider, it ends unpaid", async () => {
    await provider.send("POST", `${SHOP}/checkouts/${poster}/expire`);
    expect(await deliver(await webhookOf(poster))).toMatchObject({
      answer: { outcome: "processed" },
    });
    await member.goto("/shop");
    await expect(rowOf(member, "Poster")).toContainText("Checkout closed");
    expect(await buy(member, "Poster"), "a new checkout").not.toBe(poster);
    expect(await itemOf(mia.api, "Poster")).toMatchObject({
      attempts: ["pending", "expired"],
      paid: false,
    });
  });

  await step("each attempt is on record once", async () => {
    expect(
      await site.sql(
        "select amount, currency, status from core_payments order by amount, status",
      ),
    ).toEqual([
      ["500", "usd", "succeeded"],
      ["1200", "usd", "expired"],
      ["1200", "usd", "pending"],
    ]);
  });
});
