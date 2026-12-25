import { createForum, createTopic } from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import {
  askSearch,
  openSearch,
  resultCount,
  resultOf,
} from "../fixtures/search.ts";
import { CORE, FORUM } from "../fixtures/site.ts";

const PUBLIC = "Swimming at zanderfish pier";
const PRIVATE = "Winter rota for zanderfish";
const EDITED = "Summer rota for zanderfish";
const TOPIC = "/forum/topics/2-winter-rota-for-zanderfish";
/** Everything of the private topic but the word that is searched for. */
const SECRETS = ["Winter rota", "Summer rota", "quokka", "walrus"];

/** What somebody gets who may only read the public topic. */
const ONLY_PUBLIC = { counted: 1, leaks: [], titles: [PUBLIC], total: 1 };

journey("SEARCH-01", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  const admin = await site.staff(ada);
  const kim = await site.register("Kim Keeper");
  const mia = await site.register("Mia Member");
  const { id: crew } = await admin.send<{ id: number }>(
    "POST",
    `${CORE}/admin/roles/create`,
    { name: [{ languageCode: "en", value: "Crew" }] },
  );
  const { edges: roles } = await admin.send<{
    edges: { default: boolean; id: number }[];
  }>("GET", `${CORE}/admin/roles/list?first=100&orderBy=id&order=asc`);
  const setCrew = async ({ id }: { id: number }, member: boolean) =>
    admin.send("PATCH", `${CORE}/admin/users/${String(id)}`, {
      roleId: roles.find(role => role.default)?.id,
      secondaryRoleIds: member ? [crew] : [],
    });
  await setCrew(kim, true);
  const harbour = await createForum(admin, "Harbour talk");
  const room = await createForum(admin, "Crew room");
  const rule = { mode: "roles", roleIds: [crew] };
  await admin.send(
    "PUT",
    `${FORUM}/admin/content/forum_forums/${String(room)}/access`,
    { overrides: { read: rule, view: rule } },
  );
  await createTopic(mia, {
    forum: harbour,
    text: "Mind the steps at low tide.",
    title: PUBLIC,
  });
  await createTopic(kim, {
    forum: room,
    text: "The quokka key hangs behind the door.",
    title: PRIVATE,
  });

  const guest = await site.guest();
  const reader = await visitor("guest");
  const member = await visitor("member", { as: mia });
  const staff = await visitor("staff", { as: ada, staff: true });

  await step("a restricted topic leaves no trace in the search", async () => {
    // Staff permissions open nothing on the public site: only the forum's
    // rule does, and it names the crew alone.
    for (const page of [reader, member, staff]) {
      await openSearch(page, "zanderfish");
      await expect(resultCount(page, 1)).toBeVisible();
      await expect(resultOf(page, PUBLIC)).toBeVisible();
      await expect(resultOf(page, "Crew room")).toHaveCount(0);
    }
    for (const client of [guest, mia.api, admin]) {
      expect(await askSearch(client, "zanderfish", SECRETS)).toEqual(
        ONLY_PUBLIC,
      );
      expect((await askSearch(client, "quokka", ["behind"])).total).toBe(0);
      expect((await client.context.get(TOPIC)).status()).toBe(404);
    }
    // The same questions do show it to the crew, so they would show a leak.
    expect(await askSearch(kim.api, "zanderfish", SECRETS)).toEqual({
      counted: 2,
      leaks: ["html", "results", "suggestions"],
      titles: [PUBLIC, PRIVATE],
      total: 2,
    });
  });

  await step("the words of a topic find it in any form", async () => {
    // Topics have no language, readers do: "steps" and "swimming" have endings
    // that a search in English cuts off.
    for (const words of ["steps", "swimming", PUBLIC]) {
      await openSearch(reader, words);
      await expect(resultCount(reader, 1)).toBeVisible();
      await expect(resultOf(reader, PUBLIC)).toBeVisible();
    }
  });

  await step("the member finds it once they join the crew", async () => {
    await setCrew(mia, true);
    await openSearch(member, "quokka");
    await expect(resultCount(member, 1)).toBeVisible();
    await expect(resultOf(member, PRIVATE)).toContainText(
      "The quokka key hangs behind the door.",
    );
  });

  await step("an edit moves the topic to its new words", async () => {
    const author = await visitor("author", { as: kim });
    await author.goto("/forum/topics/2/edit");
    await author.getByRole("textbox", { name: "Title" }).fill(EDITED);
    await author
      .getByRole("textbox", { name: "Message" })
      .fill("The walrus key is under the mat.");
    await author.getByRole("button", { name: "Save changes" }).click();
    await expect(author.getByText("Topic saved")).toBeVisible();

    await expect(async () => {
      await openSearch(member, "walrus");
      await expect(resultOf(member, EDITED)).toContainText(
        "The walrus key is under the mat.",
        { timeout: 2_000 },
      );
    }).toPass({ timeout: 20_000 });
    await openSearch(member, "quokka");
    await expect(resultCount(member, 0)).toBeVisible();
    expect(await askSearch(guest, "zanderfish", SECRETS)).toEqual(ONLY_PUBLIC);
  });

  await step("the member loses it with the role", async () => {
    await setCrew(mia, false);
    expect(await askSearch(mia.api, "zanderfish", SECRETS)).toEqual(
      ONLY_PUBLIC,
    );
    await openSearch(member, "walrus");
    await expect(resultCount(member, 0)).toBeVisible();
    await expect(resultOf(member, EDITED)).toHaveCount(0);
  });

  const access = staff.getByRole("dialog", { name: "Edit access" });
  const openAccess = async () => {
    await staff
      .getByRole("button", { name: "More actions for Crew room" })
      .click();
    await staff.getByRole("menuitem", { name: "Edit access" }).click();
    await expect(access).toBeVisible();
  };
  const saveAccess = async () => {
    await access.getByRole("button", { name: "Save access" }).click();
    await expect(access).toHaveCount(0);
  };

  await step("staff open the forum and guests find it", async () => {
    await staff.goto("/admin/forum/forums");
    await openAccess();
    await access.getByRole("switch", { name: "Inherit View" }).click();
    await access.getByRole("switch", { name: "Inherit Read" }).click();
    await saveAccess();

    await openSearch(reader, "zanderfish");
    await expect(resultCount(reader, 2)).toBeVisible();
    await resultOf(reader, EDITED).getByRole("link", { name: EDITED }).click();
    await expect(
      reader.getByRole("heading", { level: 1, name: EDITED }),
    ).toBeVisible();
    // Kept by the shared page cache now, so closing the forum has to clear it.
    expect((await guest.context.get(TOPIC)).status()).toBe(200);
  });

  await step("closed to guests, it is gone for them at once", async () => {
    await openAccess();
    await access.getByRole("switch", { name: "Inherit View" }).click();
    await access.getByRole("checkbox", { name: "Guests: View" }).click();
    await saveAccess();

    expect(await askSearch(guest, "zanderfish", SECRETS)).toEqual(ONLY_PUBLIC);
    expect((await guest.context.get(TOPIC)).status()).toBe(404);
    await openSearch(reader, "zanderfish");
    await expect(resultCount(reader, 1)).toBeVisible();
    await expect(resultOf(reader, EDITED)).toHaveCount(0);
    // Members keep it: the rule only names guests.
    await openSearch(member, "zanderfish");
    await expect(resultCount(member, 2)).toBeVisible();
  });
});
