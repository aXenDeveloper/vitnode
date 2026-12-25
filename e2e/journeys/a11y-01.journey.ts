import type { Page } from "@playwright/test";

import { solidPng } from "../fixtures/images.ts";
import { expect, journey, keepScreenshot, step } from "../fixtures/journey.ts";
import { expectFocusKeptIn, tabTo } from "../fixtures/keyboard.ts";

// The words the site shows, where the Polish app has a translation of its own.
const ENGLISH = { close: "Close", menu: "Menu" };
const POLISH = { close: "Zamknij", menu: "Menu strony" };

const editAvatar = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Edit avatar" });
const avatarDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Edit avatar" });
const menuButton = (page: Page, words: typeof ENGLISH) =>
  page.getByRole("banner").getByRole("button", { name: words.menu });
const menuDialog = (page: Page, words: typeof ENGLISH) =>
  page.getByRole("dialog", { name: words.menu });

/** From here on nothing is clicked: every action is a key. */
const openAvatarDialog = async (page: Page): Promise<void> => {
  await tabTo(page, editAvatar(page));
  await page.keyboard.press("Enter");
  await expect(avatarDialog(page)).toBeVisible();
};

const openMenu = async (page: Page, words: typeof ENGLISH): Promise<void> => {
  await tabTo(page, menuButton(page, words));
  await page.keyboard.press("Enter");
  await expect(menuDialog(page, words)).toBeVisible();
};

journey("A11Y-01", async ({ site, visitor }) => {
  // The first account is the administrator; the member is a plain one.
  await site.register("Ada Admin");
  const mia = await site.register("Mia Member");
  const page = await visitor("member", {
    as: mia,
    viewport: { height: 844, width: 390 },
  });
  const html = page.locator("html");

  await step("leave a dialog without saving", async () => {
    await page.goto("/settings");
    const dialog = avatarDialog(page);
    await openAvatarDialog(page);
    await expectFocusKeptIn(page, dialog, 5);
    await tabTo(page, dialog.getByRole("button", { name: "Cancel" }));
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(editAvatar(page)).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(editAvatar(page)).toBeFocused();
  });

  await step("change theme and language in the narrow menu", async () => {
    await page.goto("/forum");
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Skip to content" }),
    ).toBeFocused();

    const menu = menuDialog(page, ENGLISH);
    await openMenu(page, ENGLISH);
    await expectFocusKeptIn(page, menu, 3);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(menuButton(page, ENGLISH)).toBeFocused();

    await openMenu(page, ENGLISH);
    const dark = menu.getByRole("button", { name: "Dark" });
    await tabTo(page, dark);
    await page.keyboard.press("Space");
    await expect(dark).toHaveAttribute("aria-pressed", "true");
    await expect(html).toHaveClass(/\bdark\b/);
    await tabTo(page, menu.getByRole("combobox", { name: "Language" }));
    await page.keyboard.press("P");
    await expect(page).toHaveURL(/\/pl\/forum$/);
    await expect(html).toHaveAttribute("lang", "pl");
  });

  await step("walk the Polish menu to another page", async () => {
    await page.goto("/pl/forum");
    await expect(html).toHaveClass(/\bdark\b/);
    const menu = menuDialog(page, POLISH);
    await openMenu(page, POLISH);
    await keepScreenshot(page, "narrow-menu-in-polish");
    await tabTo(page, menu.getByRole("button", { name: POLISH.close }));
    await page.keyboard.press("Enter");
    await expect(menu).toBeHidden();
    await expect(menuButton(page, POLISH)).toBeFocused();

    await openMenu(page, POLISH);
    await tabTo(page, menu.getByRole("link", { name: "Settings" }));
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/pl\/settings$/);
    await expect(menu).toBeHidden();
  });

  await step("save a dialog in Polish", async () => {
    const dialog = avatarDialog(page);
    // Listening takes a moment to reach the browser, and a key, unlike a
    // click, doesn't wait for it: start well before the key that needs it.
    const chooser = page.waitForEvent("filechooser", { timeout: 30_000 });
    await openAvatarDialog(page);
    await expect(
      dialog.getByRole("button", { name: POLISH.close }),
    ).toBeVisible();
    await tabTo(page, dialog.getByRole("button", { name: /^Drop an image/ }));
    await page.keyboard.press("Enter");
    await (
      await chooser
    ).setFiles({
      buffer: solidPng(320, [0, 128, 128]),
      mimeType: "image/png",
      name: "sail.png",
    });
    const zoom = dialog.getByRole("slider", { name: "Zoom" });
    await tabTo(page, zoom);
    await page.keyboard.press("ArrowRight");
    await expect(zoom).not.toHaveValue("1");
    await tabTo(page, dialog.getByRole("button", { name: "Upload image" }));
    await page.keyboard.press("Enter");
    await expect(page.getByText("Avatar updated")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(editAvatar(page)).toBeFocused();

    await page.reload();
    await expect(html).toHaveAttribute("lang", "pl");
    await openAvatarDialog(page);
    await expect(
      dialog.getByRole("radio", { name: /^Remove avatar/ }),
    ).toBeVisible();
  });
});
