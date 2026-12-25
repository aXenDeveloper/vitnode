import { expect, type Locator, type Page } from "@playwright/test";

/** What a person does on the sign-in, sign-up and AdminCP forms. */
export const fillRegistration = async (
  page: Page,
  { email, name, password }: { email: string; name: string; password: string },
): Promise<void> => {
  const form = page.getByRole("main");
  await form.getByLabel("Username").fill(name);
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form
    .getByRole("checkbox", { name: "Accept the Terms of Service" })
    .check();
  await form.getByRole("button", { name: "Create account" }).click();
};

export const signIn = async (
  page: Page,
  { email, password }: { email: string; password: string },
): Promise<void> => {
  await page.goto("/login");
  const form = page.getByRole("main");
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in", exact: true }).click();
};

export const signInToAdmin = async (
  page: Page,
  { email, password }: { email: string; password: string },
): Promise<void> => {
  await page.goto("/admin");
  const form = page.getByRole("main");
  await expect(form.getByRole("heading", { name: "AdminCP" })).toBeVisible();
  await form.getByLabel("Email").fill(email);
  await form.getByLabel("Password").fill(password);
  await form.getByRole("button", { name: "Sign in" }).click();
};

/** The menu a signed-in member opens from the header. */
export const accountMenu = (page: Page, name: string) =>
  page.getByRole("banner").getByRole("button", { name });

/**
 * Opens a group of the AdminCP menu and waits until it has slid open. Before
 * that its links still move: one pressed on "Files" and released on "Plugins"
 * is a click on neither.
 */
export const openMenuGroup = async (
  menu: Locator,
  name: string,
): Promise<void> => {
  await menu.getByRole("button", { name }).click();
  await menu.evaluate(async element => {
    // The slide starts a frame after the click.
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    await Promise.allSettled(
      element.getAnimations({ subtree: true }).map(({ finished }) => finished),
    );
  });
};

/** The comments of a topic or article. The heading that names it counts them. */
export const commentsOf = (page: Page) =>
  page.getByRole("region", { name: /comments?$/i });

/**
 * Opens a page until it shows what was just published. A cached page is
 * documented to answer once with its previous copy while the new one renders,
 * so only the last answer counts.
 */
export const openUntilVisible = async (
  page: Page,
  path: string,
  content: (page: Page) => Locator,
): Promise<void> => {
  await expect(async () => {
    await page.goto(path);
    await expect(content(page)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
};
