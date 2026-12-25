import type { Page } from "@playwright/test";

import { expect, journey, keepScreenshot, step } from "../fixtures/journey.ts";
import { openUntilVisible } from "../fixtures/pages.ts";

const PHONE = {
  hasTouch: true,
  isMobile: true,
  viewport: { height: 844, width: 390 },
};

/** The links of the header menu, in order. */
const headerLinks = (page: Page) =>
  page.getByRole("banner").getByRole("navigation").getByRole("link");

journey("ADM-02", async ({ site, visitor }) => {
  const admin = await visitor("administrator", {
    as: await site.register("Ada Admin"),
    staff: true,
  });
  const main = admin.getByRole("main");
  const save = async () => {
    await main.getByRole("button", { name: "Save changes" }).click();
    await expect(main.getByText("Unsaved changes")).toBeHidden();
  };
  const guest = await visitor("guest");
  const phone = await visitor("guest on a phone", PHONE);

  await step("a guest sees the menu the site came with", async () => {
    await guest.goto("/blog");
    await expect(headerLinks(guest)).toHaveText([
      "Blog",
      "Forum",
      "Discover",
      "Search",
    ]);
    await expect(guest).toHaveTitle("Blog - VitNode");
  });

  await step("add a link and take another away", async () => {
    await admin.goto("/admin/core/system/navigation");
    await main.getByRole("button", { exact: true, name: "Add link" }).click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByRole("button", { name: /^Custom link/ }).click();
    await dialog.getByRole("button", { name: /^Add 1/ }).click();
    // The fields beside the list belong to the selected row.
    await expect(
      main.getByRole("heading", { name: "Untitled link" }),
    ).toBeVisible();
    await main.getByRole("textbox", { name: "Label" }).fill("Open water");
    await main.getByRole("textbox", { name: "Destination" }).fill("/forum");
    await main.getByRole("button", { name: "Add to bottom bar" }).click();
    const header = main.getByRole("list", { name: "Header" });
    await header.getByRole("button", { name: /^Search/ }).click();
    await header.getByRole("button", { name: "Remove Search" }).click();
    await save();
  });

  await step("rename the site", async () => {
    await admin.goto("/admin/core/system/general");
    await main
      .getByRole("textbox", { exact: true, name: "Site name" })
      .fill("Harbour Community");
    await main.getByRole("textbox", { name: /^Short name/ }).fill("Harbour");
    await main
      .getByRole("textbox", { name: /^Site description/ })
      .fill("Boats, tides and the people who follow them.");
    await save();
    await admin.reload();
    await expect(
      main.getByRole("textbox", { exact: true, name: "Site name" }),
    ).toHaveValue("Harbour Community");
  });

  await step("a guest receives both in the page itself", async () => {
    const { context } = await site.guest();
    let html = "";
    await expect
      .poll(async () => {
        html = await (await context.get("/blog")).text();

        return html.match(/<title>([^<]*)<\/title>/)?.[1];
      })
      .toBe("Blog - Harbour");
    // Whole pages make unreadable failures, so only the answers are compared.
    const header = html.slice(
      html.indexOf("<header"),
      html.indexOf("</header"),
    );
    const home = await (await context.get("/")).text();
    expect({
      description: home.includes("Boats, tides and the people who follow"),
      link: header.includes("Open water"),
      name: html.includes('content="Harbour Community"'),
      search: header.includes('href="/search"'),
    }).toEqual({ description: true, link: true, name: true, search: false });
  });

  await step("the new link works without loading the page again", async () => {
    await openUntilVisible(guest, "/blog", page =>
      headerLinks(page).filter({ hasText: "Open water" }),
    );
    await expect(headerLinks(guest)).toHaveText([
      "Blog",
      "Forum",
      "Discover",
      "Open water",
    ]);
    await guest.evaluate(() => {
      document.documentElement.dataset.visit = "same";
    });
    await headerLinks(guest).filter({ hasText: "Open water" }).click();
    await expect(guest).toHaveURL(/\/forum$/);
    await expect(guest).toHaveTitle("Forum - Harbour");
    await expect(guest.locator("html")).toHaveAttribute("data-visit", "same");
  });

  await step("the menus of a phone follow", async () => {
    const bar = phone.getByRole("navigation", { name: "Main navigation" });
    await openUntilVisible(phone, "/blog", () =>
      bar.getByRole("link", { name: "Open water" }),
    );
    await expect(headerLinks(phone)).toHaveCount(0);
    await bar.getByRole("button", { name: "Menu" }).click();
    const menu = phone.getByRole("dialog", { name: "Menu" });
    await expect(menu.getByRole("link", { name: "Discover" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Search" })).toHaveCount(0);
    await keepScreenshot(phone, "phone-menu");
    await phone.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await bar.getByRole("link", { name: "Open water" }).click();
    await expect(phone).toHaveURL(/\/forum$/);
  });

  await step("go back to the defaults", async () => {
    await main.getByRole("button", { name: "Restore config defaults" }).click();
    await save();
    await admin.goto("/admin/core/system/navigation");
    await main.getByRole("button", { name: "Reset to default" }).click();
    await save();
    await openUntilVisible(guest, "/blog", page =>
      headerLinks(page).filter({ hasText: "Search" }),
    );
    await expect(headerLinks(guest)).toHaveText([
      "Blog",
      "Forum",
      "Discover",
      "Search",
    ]);
    await expect(guest).toHaveTitle("Blog - VitNode");
  });
});
