import type { Page } from "@playwright/test";

import { solidPng } from "../fixtures/images.ts";
import { expect, journey, keepScreenshot, step } from "../fixtures/journey.ts";
import { accountMenu, openUntilVisible, signIn } from "../fixtures/pages.ts";
import { type ApiClient, CORE } from "../fixtures/site.ts";

const PROFILE = "/users/Mia-Member";
const TEAL = [0, 128, 128] as const;

/** Three questions about the member, one for each audience. */
const addProfileFields = async (admin: ApiClient): Promise<void> => {
  const inEnglish = (value: string) => [{ languageCode: "en", value }];
  const { id } = await admin.send<{ id: number }>(
    "POST",
    `${CORE}/admin/profile-fields/categories`,
    { label: inEnglish("Sailing") },
  );
  for (const [key, label, audience] of [
    ["port", "Home port", "public"],
    ["boat", "Boat", "members"],
    ["kin", "Next of kin", "owner"],
  ]) {
    await admin.send("POST", `${CORE}/admin/profile-fields/create`, {
      audience,
      categoryId: id,
      description: [],
      editableBy: "member",
      key,
      label: inEnglish(label),
      required: false,
      roleIds: [],
      settings: { maxLength: 80 },
      status: "active",
      type: "text",
    });
  }
};

const avatarOf = (page: Page) =>
  page.getByRole("main").getByRole("img", { exact: true, name: "Mia Member" });

const avatarPath = async (page: Page): Promise<string> => {
  await expect(avatarOf(page)).toHaveAttribute("src", /\/avatars\//);

  // Only the path: without VITNODE_API_URL, which the docs tell a single app
  // to leave unset, the picture names http://localhost:3000 on every site.
  return new URL((await avatarOf(page).getAttribute("src")) ?? "").pathname;
};

/** The color in the middle of a picture, as this visitor's browser reads it. */
const middleOf = async (page: Page, path: string): Promise<number[]> =>
  page.evaluate(async source => {
    const response = await fetch(source);
    if (!response.ok) return [];
    const picture = await createImageBitmap(await response.blob());
    const canvas = document.createElement("canvas");
    canvas.width = picture.width;
    canvas.height = picture.height;
    const context = canvas.getContext("2d");
    context?.drawImage(picture, 0, 0);
    const middle = context?.getImageData(
      Math.floor(picture.width / 2),
      Math.floor(picture.height / 2),
      1,
      1,
    );

    return [...(middle?.data ?? [])].slice(0, 3);
  }, path);

const expectTeal = async (page: Page, path: string): Promise<void> => {
  const middle = await middleOf(page, path);
  expect(middle).toHaveLength(3);
  for (const [channel, value] of TEAL.entries()) {
    // The picture is stored compressed, so a shade may move a little.
    expect(Math.abs(middle[channel] - value)).toBeLessThan(12);
  }
};

const definition = (page: Page, value: string) =>
  page.getByRole("definition").filter({ hasText: value });

journey("USER-01", async ({ site, visitor }) => {
  const admin = await site.staff(await site.register("Ada Admin"));
  await addProfileFields(admin);
  const mia = await site.register("Mia Member");
  const noah = await site.register("Noah Neighbour");

  const member = await visitor("member A", { as: mia });
  const settings = member.getByRole("main");
  await step("fill in the profile", async () => {
    await member.goto("/settings");
    await settings.getByRole("textbox", { name: "Headline" }).fill("At dawn");
    await settings.getByRole("textbox", { name: "Home port" }).fill("Gdynia");
    await settings.getByRole("textbox", { name: "Boat" }).fill("Heron");
    await settings.getByRole("textbox", { name: "Next of kin" }).fill("Bea");
    await settings.getByRole("button", { name: "Save changes" }).click();
    await expect(member.getByText("Profile updated")).toBeVisible();
  });

  let avatar = "";
  await step("upload an avatar", async () => {
    const chooser = member.waitForEvent("filechooser");
    await settings.getByRole("button", { name: "Edit avatar" }).click();
    const dialog = member.getByRole("dialog", { name: "Edit avatar" });
    await dialog.getByRole("button", { name: /^Drop an image/ }).click();
    await (
      await chooser
    ).setFiles({
      buffer: solidPng(320, TEAL),
      mimeType: "image/png",
      name: "sail.png",
    });
    await expect(
      dialog.getByRole("application", { name: "Crop preview" }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Upload image" }).click();
    await expect(member.getByText("Avatar updated")).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  await step("others see it, each only what they may", async () => {
    const guest = await visitor("guest");
    await openUntilVisible(guest, PROFILE, page => definition(page, "Gdynia"));
    await expect(guest.getByText("At dawn")).toBeVisible();
    avatar = await avatarPath(guest);
    await expectTeal(guest, avatar);
    await expect(definition(guest, "Heron")).toBeHidden();
    await expect(definition(guest, "Bea")).toBeHidden();

    const other = await visitor("member B", { as: noah });
    await other.goto(PROFILE);
    await expect(definition(other, "Gdynia")).toBeVisible();
    await expect(definition(other, "Heron")).toBeVisible();
    await expect(definition(other, "Bea")).toBeHidden();
    expect(await avatarPath(other)).toBe(avatar);
    await expect(other.getByText("Online now").first()).toBeVisible();
    await keepScreenshot(other, "profile-seen-by-another-member");

    // Neither is it in what the server sends them.
    const { context } = await site.guest();
    const fields = `${CORE}/users/profile-fields/${String(mia.id)}`;
    const toGuest = await (await context.get(fields)).text();
    expect(toGuest).toContain("Gdynia");
    expect(toGuest).not.toContain("Heron");
    expect(toGuest).not.toContain("Bea");
    expect(await (await context.get(PROFILE)).text()).not.toContain("Heron");
    expect((await context.get(`${fields}/viewer`)).status()).toBe(401);
    const toMember = await noah.api.context.get(`${fields}/viewer`);
    expect(toMember.status()).toBe(200);
    expect(await toMember.text()).toContain("Heron");
    expect(await toMember.text()).not.toContain("Bea");
  });

  const followers = `${CORE}/users/${String(mia.id)}/followers`;
  await step("choose to be private", async () => {
    expect(await noah.api.status("GET", followers)).toBe(200);
    await member.goto("/settings/privacy");
    await settings.getByRole("switch", { name: "Browse anonymously" }).click();
    await expect(member.getByText("You’re browsing anonymously")).toBeVisible();
    await settings
      .getByRole("switch", { name: "Show who follows me and who I follow" })
      .click();
    await expect.poll(async () => noah.api.status("GET", followers)).toBe(403);
  });

  await step("the choice holds for another member and a guest", async () => {
    const other = await visitor("member B again", { as: noah });
    await other.goto(PROFILE);
    await expect(definition(other, "Heron")).toBeVisible();
    await expect(other.getByText("Activity hidden")).toBeVisible();
    await expect(other.getByText("Online now")).toBeHidden();

    const guest = await visitor("guest again");
    // What a member hid is gone at once, not after one more old copy.
    await guest.goto(PROFILE);
    await expect(guest.getByText("Activity hidden")).toBeVisible();
    await expect(guest.getByText("Online now")).toBeHidden();
    const { status } = await site.guest();
    expect(await status("GET", followers)).toBe(403);
  });

  await step("a new session finds everything as it was left", async () => {
    const fresh = await visitor("member A, new session");
    await signIn(fresh, mia);
    await expect(accountMenu(fresh, mia.name)).toBeVisible();
    await fresh.goto("/settings");
    const main = fresh.getByRole("main");
    for (const [name, value] of [
      ["Headline", "At dawn"],
      ["Home port", "Gdynia"],
      ["Boat", "Heron"],
      ["Next of kin", "Bea"],
    ]) {
      await expect(main.getByRole("textbox", { name })).toHaveValue(value);
    }
    await fresh.goto("/settings/privacy");
    await expect(
      main.getByRole("switch", { name: "Browse anonymously" }),
    ).toBeChecked();
    await expect(
      main.getByRole("switch", {
        name: "Show who follows me and who I follow",
      }),
    ).not.toBeChecked();
  });
});
