import { expect, journey, step } from "../fixtures/journey.ts";
import {
  accountMenu,
  fillRegistration,
  signIn,
  signInToAdmin,
} from "../fixtures/pages.ts";
import { CORE, linksOf } from "../fixtures/site.ts";

const MAX = {
  email: "max@members.test",
  name: "Max Member",
  password: "Synthetic-Max-1!",
};

journey("AUTH-01", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  const page = await visitor("member");

  await step("register a second account in the browser", async () => {
    await page.goto("/register");
    await fillRegistration(page, MAX);
  });

  await step("confirm the emailed link", async () => {
    const mail = await site.mailTo(MAX.email);
    const link = linksOf(mail).find(url => url.includes("verify-email"));
    expect(link, "the confirmation email has a link").toBeDefined();
    await page.goto(link ?? "");
    const confirm = page
      .getByRole("main")
      .getByRole("button", { name: /confirm|verify/i });
    if (await confirm.isVisible()) await confirm.click();
  });

  await step("sign in as a member", async () => {
    await signIn(page, MAX);
    await expect(accountMenu(page, MAX.name)).toBeVisible();
  });

  await step("the AdminCP refuses the member", async () => {
    await signInToAdmin(page, MAX);
    await expect(page.getByRole("alert")).toBeVisible();
    await page.goto("/admin/core/users");
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeHidden();
    expect(
      await page
        .context()
        .request.get(`${CORE}/admin/users/list`)
        .then(response => response.status()),
    ).toBe(403);
  });

  await step("the first administrator keeps access", async () => {
    const admin = await visitor("administrator");
    await signInToAdmin(admin, ada);
    await expect(
      admin.getByRole("navigation", { name: "Main navigation" }),
    ).toBeVisible();
    expect(
      (await admin.context().request.get(`${CORE}/admin/users/list`)).status(),
    ).toBe(200);
    expect(
      await site.sql(
        "select count(*) from core_admin_sessions s join core_users u on u.id = s.\"userId\" where u.email = 'max@members.test'",
      ),
    ).toEqual([["0"]]);
  });

  await step("signing out ends the session", async () => {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings/);
    await accountMenu(page, MAX.name).click();
    await page.getByRole("menuitem", { name: /sign out|log out/i }).click();
    await expect(
      page.getByRole("banner").getByRole("link", { name: "Sign in" }),
    ).toBeVisible();
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login/);
  });
});
