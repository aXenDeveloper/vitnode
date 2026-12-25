import type { Page } from "@playwright/test";

import { createForum, createTopic } from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { openUntilVisible, signInToAdmin } from "../fixtures/pages.ts";
import { type Account, CORE, FORUM } from "../fixtures/site.ts";

const mainNavigation = (page: Page) =>
  page.getByRole("navigation", { name: "Main navigation" });

/** Creates a staff entry in the AdminCP and stops at its permissions. */
const addStaff = async (
  page: Page,
  list: "admins" | "moderators",
  kind: "Member" | "Role",
  name: string,
): Promise<void> => {
  const main = page.getByRole("main");
  await page.goto(`/admin/core/staff/${list}/create`);
  await main.getByRole("tab", { name: kind }).click();
  // Both pickers are on the page while one tab makes way for the other.
  await main
    .getByRole("button", { name: `Select a ${kind.toLowerCase()}` })
    .click();
  await page.getByRole("option", { name }).click();
  await main.getByRole("button", { name: "Add staff member" }).click();
  await expect(
    main.getByRole("heading", { name: "Edit permissions" }),
  ).toBeVisible();
};

/** Shows the permissions one plugin has in one group. */
const openGroup = async (page: Page, plugin: string, group: string) => {
  const main = page.getByRole("main");
  await main
    .getByRole("button", { name: new RegExp(`${plugin} \\d+/\\d+ granted`) })
    .click();
  await main.getByRole("button", { name: group, exact: true }).click();
};

const savePermissions = async (page: Page): Promise<void> => {
  await page
    .getByRole("main")
    .getByRole("button", { name: "Save changes" })
    .click();
  await expect(page.getByText("Permissions saved")).toBeVisible();
};

journey("ADM-01", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  const mia = await site.register("Mia Member");
  const noah = await site.register("Noah Neighbour");
  const api = await site.staff(ada);
  const harbour = await createTopic(noah, {
    forum: await createForum(api, "Harbour talk"),
    text: "The pier light flickers.",
    title: "Pier light",
  });
  const engine = await createTopic(noah, {
    forum: await createForum(api, "Engine room"),
    text: "The pump is loud.",
    title: "Loud pump",
  });
  const admin = await visitor("administrator", { as: ada, staff: true });
  const main = admin.getByRole("main");
  const staff = await visitor("staff", { as: mia });
  const topicMenu = async (topic: { id: number }) => {
    await staff.goto(`/forum/topics/${String(topic.id)}`);
    await staff.getByRole("button", { name: "More topic actions" }).click();
    await expect(
      staff.getByRole("menuitem", { name: "Report topic" }),
    ).toBeVisible();
  };
  const closeTopic = staff.getByRole("menuitem", { name: "Close topic" });
  const closeStatus = async ({ api: member }: Account, id: number) =>
    member.status("POST", `${FORUM}/content/topics/${String(id)}/close`);

  await step("a member cannot moderate or administrate", async () => {
    expect(await closeStatus(mia, harbour.id)).toBe(403);
    expect(
      await mia.api.status("POST", `${CORE}/users/sign_in`, {
        email: mia.email,
        isAdmin: true,
        password: mia.password,
      }),
    ).toBe(403);
  });

  await step("let the member close topics in one forum", async () => {
    await addStaff(admin, "moderators", "Member", mia.name);
    await openGroup(admin, "Forum", "Topics");
    await main
      .getByRole("checkbox", { name: "Close and reopen topics" })
      .check();
    await main.getByRole("button", { name: "Choose where" }).click();
    const scope = admin.getByRole("dialog");
    await scope.getByRole("radio", { name: /Selected resources/ }).check();
    await scope.getByRole("checkbox", { name: "Harbour talk" }).check();
    await scope.getByRole("button", { name: "Apply scope" }).click();
    await savePermissions(admin);
  });

  await step("the permission works there and nowhere else", async () => {
    await topicMenu(engine);
    await expect(closeTopic).toBeHidden();
    expect(await closeStatus(mia, engine.id)).toBe(403);
    await topicMenu(harbour);
    await closeTopic.click();
    await expect(staff.getByText("Topic closed")).toBeVisible();
    const reader = await visitor("member B", { as: noah });
    await openUntilVisible(
      reader,
      `/forum/topics/${String(harbour.id)}`,
      page => page.getByRole("heading", { name: "Comments are closed" }),
    );
  });

  await step("give a role one part of the AdminCP", async () => {
    await admin.goto("/admin/core/users/roles");
    await main.getByRole("button", { name: "Create role" }).click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Dock crew");
    await dialog.getByRole("button", { name: "Create role" }).click();
    await expect(main.getByRole("row", { name: /Dock crew/ })).toBeVisible();
    await addStaff(admin, "admins", "Role", "Dock crew");
    await openGroup(admin, "Core", "Tags");
    await main
      .getByRole("checkbox", { exact: true, name: "View tags" })
      .check();
    await savePermissions(admin);
  });

  await step("the role opens that part and nothing else", async () => {
    const roles = await api.send<{
      edges: { id: number }[];
    }>("GET", `${CORE}/admin/roles/list?search=Dock`);
    await api.send("PATCH", `${CORE}/admin/users/${String(mia.id)}`, {
      secondaryRoleIds: [roles.edges[0].id],
    });

    // The dashboard needs a permission of its own, so go on from the menu.
    await signInToAdmin(staff, mia);
    const menu = mainNavigation(staff);
    await menu.getByRole("button", { name: "Content" }).click();
    await menu.getByRole("link", { name: "Tags" }).click();
    await expect(
      staff.getByRole("main").getByRole("heading", { name: "Tags", level: 1 }),
    ).toBeVisible();
    await expect(menu.getByRole("button", { name: "Members" })).toBeHidden();
    await expect(menu.getByRole("button", { name: "Staff" })).toBeHidden();
    await expect(
      staff.getByRole("main").getByRole("button", { name: /create|add/i }),
    ).toBeHidden();
    const { request } = staff.context();
    expect((await request.get(`${CORE}/admin/tags`)).status()).toBe(200);
    expect((await request.get(`${CORE}/admin/users/list`)).status()).toBe(403);
    expect(
      (
        await request.post(`${CORE}/admin/tags/create`, {
          data: { label: "Contraband" },
          headers: { origin: site.origin },
        })
      ).status(),
    ).toBe(403);
    await staff.goto("/admin/core/users");
    await expect(
      staff.getByRole("heading", { name: /Page not found/ }),
    ).toBeVisible();
  });

  await step("take both permissions back", async () => {
    await admin.goto("/admin/core/staff/admins");
    await main
      .getByRole("row", { name: /Dock crew/ })
      .getByRole("button", { name: /^Remove Dock crew from staff/ })
      .click();
    await admin
      .getByRole("alertdialog")
      .getByRole("button", { name: "Remove from staff" })
      .click();
    await expect(main.getByRole("row", { name: /Dock crew/ })).toBeHidden();

    await admin.goto("/admin/core/staff/moderators");
    await main
      .getByRole("row", { name: new RegExp(mia.name) })
      .getByRole("link", { name: "Edit permissions" })
      .click();
    await openGroup(admin, "Forum", "Topics");
    await main
      .getByRole("checkbox", { name: "Close and reopen topics" })
      .uncheck();
    await savePermissions(admin);
  });

  await step("the member is an ordinary member again", async () => {
    const { request } = staff.context();
    expect((await request.get(`${CORE}/admin/tags`)).status()).toBe(403);
    await staff.goto("/admin/core/content/tags");
    await expect(mainNavigation(staff)).toBeHidden();
    await topicMenu(harbour);
    await expect(
      staff.getByRole("menuitem", { name: "Reopen topic" }),
    ).toBeHidden();
    expect(
      await mia.api.status(
        "POST",
        `${FORUM}/content/topics/${String(harbour.id)}/reopen`,
      ),
    ).toBe(403);
  });
});
