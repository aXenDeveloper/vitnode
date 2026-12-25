import { expect, journey, step } from "../fixtures/journey.ts";
import { accountMenu, signIn } from "../fixtures/pages.ts";
import { CORE, linksOf } from "../fixtures/site.ts";

const NEW_PASSWORD = "Synthetic-Changed-2!";

journey("AUTH-02", async ({ site, visitor }) => {
  await site.register("Ada Admin");
  const mia = await site.register("Mia Member");
  const elsewhere = await visitor("member, signed in before", { as: mia });
  const page = await visitor("member");
  const form = page.getByRole("main");
  let link = "";

  await step("ask for a reset link on the sign-in page", async () => {
    await elsewhere.goto("/settings");
    await expect(elsewhere).toHaveURL(/\/settings$/);
    await page.goto("/login");
    await form.getByRole("button", { name: "Forgot password?" }).click();
    await form.getByLabel("Email").fill(mia.email);
    await form.getByRole("button", { name: "Send reset link" }).click();
    await expect(form.getByRole("status")).toContainText(mia.email);
  });

  await step("choose a new password from the emailed link", async () => {
    const mail = await site.mailTo(mia.email, /reset your password/i);
    link = linksOf(mail).find(url => url.includes("reset-password")) ?? "";
    expect(new URL(link).origin, "the link leads to this site").toBe(
      site.origin,
    );
    await page.goto(link);
    await form.getByLabel("Password").fill(NEW_PASSWORD);
    await form.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed")).toBeVisible();
    await expect(form.getByRole("heading", { name: "Sign in" })).toBeVisible();
  });

  await step("the old password is refused", async () => {
    await signIn(page, mia);
    await expect(form.getByRole("alert")).toContainText("didn’t match");
    await expect(accountMenu(page, mia.name)).toBeHidden();
    const guest = await site.guest();
    expect(
      await guest.status("POST", `${CORE}/users/sign_in`, {
        email: mia.email,
        password: mia.password,
      }),
    ).toBe(403);
  });

  await step("the new password signs in and stays signed in", async () => {
    await signIn(page, { ...mia, password: NEW_PASSWORD });
    await expect(accountMenu(page, mia.name)).toBeVisible();
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings$/);
  });

  await step("the session from before the reset has ended", async () => {
    await elsewhere.reload();
    await expect(elsewhere).toHaveURL(/\/login/);
  });

  await step("the link works only once", async () => {
    const other = await visitor("someone with the used link");
    await other.goto(link);
    const again = other.getByRole("main");
    await again.getByLabel("Password").fill("Synthetic-Stolen-3!");
    await again.getByRole("button", { name: "Change password" }).click();
    await expect(
      again.getByRole("heading", { name: /doesn’t work anymore/ }),
    ).toBeVisible();
    const guest = await site.guest();
    await guest.send("POST", `${CORE}/users/sign_in`, {
      email: mia.email,
      password: NEW_PASSWORD,
    });
  });
});
