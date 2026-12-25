import { expect, journey, keepScreenshot, step } from "../fixtures/journey.ts";
import { fillRegistration, signIn, signInToAdmin } from "../fixtures/pages.ts";
import { linksOf } from "../fixtures/site.ts";

const ADA = {
  email: "ada@members.test",
  name: "Ada Admin",
  password: "Synthetic-Ada-1!",
};

journey("INST-01", async ({ site, visitor }) => {
  const page = await visitor("administrator");

  await step("the database has no members", async () => {
    expect(await site.sql("select count(*) from core_users")).toEqual([["0"]]);
  });

  await step("register the first account in the browser", async () => {
    await page.goto("/register");
    await fillRegistration(page, ADA);
  });

  await step("confirm the address where the site asks for it", async () => {
    // The first account needs no confirmation: there may be no email yet.
    // Anything the site did send has to work.
    const mails = await site.mailbox(ADA.email);
    for (const link of mails.flatMap(linksOf)) {
      if (link.includes("verify")) await page.goto(link);
    }
  });

  await step("sign in to the AdminCP", async () => {
    await signInToAdmin(page, ADA);
    await expect(page).toHaveURL(/\/admin\/core/);
    await expect(
      page.getByRole("navigation", { name: "Main navigation" }),
    ).toBeVisible();
    await keepScreenshot(page, "admincp");
  });

  await step("change the short name and find it after a reload", async () => {
    await page.goto("/admin/core/system/general");
    const name = page.getByRole("textbox", { name: /^Short name/ });
    await name.fill("Harbour");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Settings saved")).toBeVisible();
    await page.reload();
    await expect(name).toHaveValue("Harbour");
  });

  await step("a guest sees the new name", async () => {
    const guest = await visitor("guest");
    await guest.goto("/login");
    await expect(guest).toHaveTitle(/Harbour/);
  });

  await step("the same account signs in again", async () => {
    const again = await visitor("administrator, second browser");
    await signIn(again, ADA);
    await expect(
      again.getByRole("banner").getByRole("button", { name: ADA.name }),
    ).toBeVisible();
  });
});
