import { expect, type Locator, type Page } from "@playwright/test";

const isFocused = async (target: Locator): Promise<boolean> =>
  target.evaluate(element => element === document.activeElement);

/** Moves on with Tab, as a person would, until `target` has the focus. */
export const tabTo = async (page: Page, target: Locator): Promise<void> => {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses += 1) {
    if (await isFocused(target)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target, "reached with Tab").toBeFocused();
};

/** Tab stays inside an open dialog instead of wandering to the page below. */
export const expectFocusKeptIn = async (
  page: Page,
  dialog: Locator,
  presses: number,
): Promise<void> => {
  const holdsFocus = async () =>
    dialog.evaluate(element => element.contains(document.activeElement));
  await expect.poll(holdsFocus).toBe(true);
  for (let press = 0; press < presses; press += 1) {
    await page.keyboard.press("Tab");
    // The focus passes a guard outside the dialog on its way round.
    await expect.poll(holdsFocus).toBe(true);
  }
};
