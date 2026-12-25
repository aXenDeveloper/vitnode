import type { Page } from "@playwright/test";

import { Authenticator } from "../fixtures/authenticator.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { accountMenu, signIn } from "../fixtures/pages.ts";
import { CORE } from "../fixtures/site.ts";

/** Browsers the devices page can tell apart by name. */
const LAPTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
const TABLET =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";

const expectSignedOut = async (page: Page): Promise<void> => {
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login/);
};

const expectSignedIn = async (page: Page): Promise<void> => {
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/settings$/);
};

journey("AUTH-03", async ({ site, visitor }) => {
  await site.register("Ada Admin");
  const mia = await site.register("Mia Member");
  const page = await visitor("member", { as: mia });
  const laptop = await visitor("member, second browser", {
    userAgent: LAPTOP,
  });
  const tablet = await visitor("member, without the phone", {
    userAgent: TABLET,
  });
  let phone: Authenticator | undefined;
  let recoveryCodes: string[] = [];

  await step("connect an authenticator app", async () => {
    await signIn(laptop, mia);
    await expect(accountMenu(laptop, mia.name)).toBeVisible();
    await page.goto("/settings/security");
    await page.getByRole("button", { name: "Set up app" }).click();
    const setup = page.getByRole("dialog");
    await setup.getByLabel("Current password").fill(mia.password);
    await setup.getByRole("button", { name: "Next" }).click();
    await setup.getByRole("button", { name: /Enter this key/ }).click();
    const key = setup.getByText(/^(?:[A-Z2-7]{4} ){7}[A-Z2-7]{4}$/);
    phone = new Authenticator((await key.textContent()) ?? "");

    await setup.getByLabel("Code from the app").fill(phone.wrongCode());
    await setup.getByRole("button", { name: "Turn on two-factor" }).click();
    await expect(setup).toContainText("That code didn’t work");
    await setup.getByLabel("Code from the app").fill(phone.code());
    await setup.getByRole("button", { name: "Turn on two-factor" }).click();
  });

  await step("save the recovery codes", async () => {
    const setup = page.getByRole("dialog");
    const codes = setup
      .getByRole("list", { name: "Recovery codes" })
      .getByRole("listitem");
    await expect(codes).toHaveCount(10);
    recoveryCodes = await codes.allTextContents();
    await setup
      .getByRole("checkbox", { name: "I saved my recovery codes" })
      .check();
    await setup.getByRole("button", { name: "Done" }).click();
    await expect(setup).toBeHidden();
    await page.reload();
    await expect(
      page.getByRole("region", { name: "Two-factor sign-in" }),
    ).toContainText("10 recovery codes left");
  });

  await step("the session in the second browser has ended", async () => {
    await expectSignedOut(laptop);
  });

  await step("the password alone no longer signs in", async () => {
    await signIn(laptop, mia);
    await expect(laptop.getByLabel("Authentication code")).toBeVisible();
    expect(
      (await laptop.context().request.get(`${CORE}/users/devices`)).status(),
    ).toBe(401);
  });

  await step("a code from the app does", async () => {
    const form = laptop.getByRole("main");
    await form.getByLabel("Authentication code").fill(phone?.code() ?? "");
    await form.getByRole("button", { name: "Verify code" }).click();
    await expect(accountMenu(laptop, mia.name)).toBeVisible();
  });

  await step("a recovery code replaces the lost app, once", async () => {
    const form = tablet.getByRole("main");
    const signInWith = async (code: string) => {
      await signIn(tablet, mia);
      await form.getByRole("button", { name: "Use a recovery code" }).click();
      await form.getByLabel("Recovery code").fill(code);
      await form.getByRole("button", { name: "Verify code" }).click();
    };
    await signInWith(recoveryCodes[0]);
    await expect(accountMenu(tablet, mia.name)).toBeVisible();
    await accountMenu(tablet, mia.name).click();
    await tablet.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(
      tablet.getByRole("banner").getByRole("link", { name: "Sign in" }),
    ).toBeVisible();

    await signInWith(recoveryCodes[0]);
    await expect(form.getByRole("alert")).toContainText(
      "That code didn’t work",
    );
    await form.getByLabel("Recovery code").fill(recoveryCodes[1]);
    await form.getByRole("button", { name: "Verify code" }).click();
    await expect(accountMenu(tablet, mia.name)).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("region", { name: "Two-factor sign-in" }),
    ).toContainText("8 recovery codes left");
  });

  await step("sign one device out from another", async () => {
    await page.goto("/settings/devices");
    const others = page.getByRole("region", { name: "Other devices" });
    const lost = others.getByRole("row", { name: /Safari/ });
    await expect(others.getByRole("row", { name: /Firefox/ })).toBeVisible();
    await lost.getByRole("button", { name: "Sign out device" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Sign out device" })
      .click();
    await expect(page.getByText("Device signed out")).toBeVisible();
    await page.reload();
    await expect(others.getByRole("row", { name: /Firefox/ })).toBeVisible();
    await expect(lost).toBeHidden();
  });

  await step("only that device has to sign in again", async () => {
    await expectSignedOut(tablet);
    await expectSignedIn(laptop);
    await expectSignedIn(page);
  });
});
