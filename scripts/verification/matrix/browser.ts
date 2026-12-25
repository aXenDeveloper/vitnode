// Runs in a process of its own, so the runner never loads a browser.
// Exit status: 0 worked, 1 failed, 3 no browser installed.
import { type Browser, chromium } from "@playwright/test";

const { BROWSER_ACCOUNT = "", BROWSER_API, BROWSER_WEB } = process.env;

const signIn = async (browser: Browser): Promise<void> => {
  const { email, name, password } = JSON.parse(BROWSER_ACCOUNT) as Record<
    string,
    string
  >;
  const page = await browser.newPage();
  const calls: string[] = [];
  page.on("response", response => {
    const { origin, pathname } = new URL(response.url());
    if (origin === BROWSER_API)
      calls.push(`${String(response.status())} ${pathname}`);
  });
  await page.goto(`${BROWSER_WEB}/login`, { waitUntil: "networkidle" });
  const main = page.getByRole("main");
  await main.getByLabel("Email").fill(email);
  await main.getByLabel("Password", { exact: true }).fill(password);
  await main.getByRole("button", { exact: true, name: "Sign in" }).click();
  await page.waitForURL(url => url.pathname !== "/login");
  // A new document: only the cookie can say who this is.
  await page.reload({ waitUntil: "networkidle" });
  await page
    .getByRole("banner")
    .getByRole("button", { name: new RegExp(name) })
    .waitFor();
  const answer = calls.find(call => call.endsWith("/users/sign_in"));
  if (answer === undefined) {
    throw new Error(`The page never called the API: ${calls.join(", ")}`);
  }
  console.log(
    `the login page of ${BROWSER_WEB} got “${answer}” from ${BROWSER_API}, and a reload shows ${name}`,
  );
};

const main = async (): Promise<number> => {
  const browser = await chromium.launch().catch((error: unknown) => {
    console.error(error);

    return null;
  });
  if (browser === null) return 3;
  try {
    await signIn(browser);

    return 0;
  } catch (error) {
    console.error(error);

    return 1;
  } finally {
    await browser.close();
  }
};

main().then(
  code => process.exit(code),
  () => process.exit(1),
);
