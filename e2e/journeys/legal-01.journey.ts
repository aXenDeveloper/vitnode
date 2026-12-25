import { createForum, textDocument } from "../fixtures/community.ts";
import { expect, journey, step } from "../fixtures/journey.ts";
import { signIn } from "../fixtures/pages.ts";
import { type ApiClient, CORE, FORUM } from "../fixtures/site.ts";

const OLD_TEXT = "Moor on the left.";
const NEW_TEXT = "Moor on the right, engines off.";
const CONSENT = "I accept the harbour rules.";

const accept = async (api: ApiClient, version: number) =>
  api.send<{ created: boolean }>("POST", `${CORE}/legal/terms/accept`, {
    accepted: true,
    languageCode: "en",
    version,
  });

journey("LEGAL-01", async ({ site, visitor }) => {
  const ada = await site.register("Ada Admin");
  const admin = await site.staff(ada);
  const forum = await createForum(admin, "Harbour talk");
  const mia = await site.register("Mia Member");
  const { revision } = await admin.send<{ revision: number }>(
    "PUT",
    `${CORE}/admin/legal/terms/draft`,
    {
      effectiveAt: null,
      revision: 0,
      sourceVersion: null,
      termsAction: "require",
      translations: [
        {
          acceptanceLabel: CONSENT,
          body: textDocument(OLD_TEXT),
          languageCode: "en",
          summary: "The first rules of the harbour.",
          title: "Harbour terms",
        },
      ],
    },
  );
  await admin.send("POST", `${CORE}/admin/legal/terms/announce`, {
    draftRevision: revision,
    notifyMembers: true,
    requestKey: crypto.randomUUID(),
  });
  await accept(admin, 1);
  await accept(mia.api, 1);
  const post = async (title: string) =>
    mia.api.status("POST", `${FORUM}/content/topics`, {
      values: { body: textDocument("Hello."), forum, title },
    });
  const acceptances = async (version: number) =>
    admin.send<{
      items: { acceptedAt: string; source: string; user: { name: string } }[];
    }>(
      "GET",
      `${CORE}/admin/legal/terms/versions/${String(version)}/acceptances`,
    );
  const before = await acceptances(1);
  expect(before.items.map(({ user }) => user.name)).toContain(mia.name);
  expect(await post("Before the change")).toBe(201);

  const staff = await visitor("administrator", { as: ada, staff: true });
  await step("an administrator announces revised terms", async () => {
    await staff.goto("/admin/core/system/legal/terms/edit");
    await staff
      .getByRole("textbox", { name: "Summary of changes" })
      .fill("Boats now moor on the right.");
    await staff.getByRole("textbox", { name: "Text" }).fill(NEW_TEXT);
    await staff.getByRole("button", { name: "Save draft" }).first().click();
    await expect(staff.getByText("Draft saved")).toBeVisible();
    await staff
      .getByRole("button", { name: "Announce version 2" })
      .first()
      .click();
    await staff
      .getByRole("alertdialog")
      .or(staff.getByRole("dialog"))
      .getByRole("button", { name: "Announce version 2" })
      .click();
    await expect(staff.getByText("Version 2 announced")).toBeVisible();
  });

  const member = await visitor("member", { as: mia });
  await step("the member can't post before accepting them", async () => {
    expect(await post("Too early")).toBe(403);
    await member.goto("/blog");
    await expect(member).toHaveURL(/\/terms\/accept/);
    const main = member.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "Our Terms of Service have changed" }),
    ).toBeVisible();
    await expect(main).toContainText("Boats now moor on the right.");
    await expect(
      main.getByRole("button", { name: "Accept and continue" }),
    ).toBeDisabled();
  });

  await step("accepting them leads back to the page", async () => {
    const main = member.getByRole("main");
    await main.getByRole("checkbox", { name: CONSENT }).click();
    await main.getByRole("button", { name: "Accept and continue" }).click();
    await expect(member).toHaveURL(/\/blog$/);
    expect(await post("After accepting")).toBe(201);
  });

  await step("nobody asks again, on this device or another", async () => {
    await member.goto("/forum");
    await expect(member).toHaveURL(/\/forum$/);
    const second = await visitor("member, second browser");
    await signIn(second, mia);
    await expect(second).not.toHaveURL(/\/login/);
    await second.goto("/forum");
    await expect(second).toHaveURL(/\/forum$/);
    // A repeated answer is the same acceptance, not another record.
    expect(await accept(mia.api, 2)).toMatchObject({ created: false });
  });

  await step("the first acceptance is still on record", async () => {
    expect(await acceptances(1)).toEqual(before);
    expect((await acceptances(2)).items.map(({ user }) => user.name)).toEqual([
      mia.name,
    ]);
    await staff.goto("/admin/core/system/legal");
    await staff
      .getByRole("row", { name: /^v1 / })
      .getByRole("button", { name: "View version 1" })
      .click();
    const sheet = staff.getByRole("dialog");
    await expect(sheet).toContainText(OLD_TEXT);
    await expect(sheet).toContainText(/Acceptances.*2 of/);
    await staff.goto(`/admin/core/users/${String(mia.id)}`);
    const terms = staff.getByRole("region", { name: "Terms of Service" });
    await expect(terms).toContainText("Up to date");
    await expect(
      terms.getByRole("listitem").filter({ hasText: "Version 2" }),
    ).toContainText(/Accepted .*English/);
  });

  await step("guests read the version in effect only", async () => {
    const guest = await visitor("guest");
    await guest.goto("/terms");
    await expect(guest.getByRole("main")).toContainText(NEW_TEXT);
    await guest.goto("/terms/versions/1");
    await expect(guest.getByText(OLD_TEXT)).toHaveCount(0);
    expect(
      await (
        await site.guest()
      ).status("GET", `${CORE}/legal/terms/versions/1`),
      "an archived version is for the AdminCP only",
    ).toBe(404);
  });
});
