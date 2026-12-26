import { api } from "./lib/client";
import { richText } from "./lib/rich-text";
import { defineDemoModule } from "./types";

const adminPath = api("@vitnode/docs", "/admin");
interface Saved {
  id: number;
  version: number;
}
interface Tree {
  source: string;
  items: (Saved & { path: string; locale: string })[];
}

const pages = [
  {
    path: "guides/notifications",
    title: "Choose which updates to receive",
    description:
      "Follow a conversation and switch between instant alerts and a quieter inbox.",
    icon: "Bell",
    text: `## Follow a discussion

Open a topic and select **Follow**. You can receive a notification on the site, by email or both.

## Adjust your preferences

1. Open your account settings.
2. Select **Notifications**.
3. Choose how you want to hear about new replies.

!info You can still read a topic after you stop following it.`,
  },
  {
    path: "guides/notifications",
    locale: "pl",
    title: "Wybierz powiadomienia",
    description:
      "Obserwuj dyskusję i zdecyduj, gdzie chcesz otrzymywać informacje o odpowiedziach.",
    icon: "Bell",
    text: `## Obserwuj dyskusję

Otwórz temat i wybierz **Obserwuj**. Możesz otrzymywać powiadomienia na stronie lub e-mailem.

## Zmień ustawienia

1. Przejdź do ustawień konta.
2. Otwórz **Powiadomienia**.
3. Wybierz, gdzie chcesz otrzymywać informacje o odpowiedziach.`,
  },
  {
    path: "guides/account-access",
    title: "Get back into your account",
    description:
      "Request a sign-in link and check the most common causes of missing email.",
    icon: "Key",
    text: `## Reset your password

Choose **Forgot password** on the sign-in screen. Enter the email address you used to create your account.

## Check your inbox

- Open the newest message.
- Check your spam folder if the email is missing.
- Contact an administrator if you no longer have access to that mailbox.`,
  },
  {
    path: "guides/trusted-devices",
    title: "Review connected devices",
    description: "A checklist for checking where you are signed in.",
    icon: "Devices",
    draft: true,
    text: "## Review your sessions\n\nOpen account settings and review the devices on your account.",
  },
];

export const docsDemo = defineDemoModule<{ ids: number[] }>({
  id: "docs",
  path: "/help/guides/notifications",
  description:
    "Help guides alongside repository pages, a Polish translation and a private draft",
  initialState: () => ({ ids: [] }),
  conflict: async (admin, runs) => {
    const result = await admin.request<Tree>(adminPath + "/tree");
    if (result.status === 404 || result.data?.source === "files") return null;
    if (!result.ok)
      return { what: "The documentation working tree could not be checked" };
    const existing = result.data.items.find(row =>
      pages.some(
        page => page.path === row.path && (page.locale ?? "en") === row.locale,
      ),
    );
    if (!existing) return null;
    return {
      what: "A documentation page already uses " + existing.path,
      runId: runs.find(run => run.state.ids.includes(existing.id))?.runId,
    };
  },
  seed: async ({ admin, log, save }, state) => {
    const result = await admin.request<Tree>(adminPath + "/tree");
    if (result.status === 404 || result.data?.source === "files") {
      log("Skipping documentation because the editorial API is disabled.");
      return;
    }
    for (const [position, page] of pages.entries()) {
      const body = {
        kind: "page",
        path: page.path,
        locale: page.locale ?? "en",
        position,
        title: page.title,
        description: page.description,
        href: "",
        icon: page.icon,
        content: richText(page.text),
      };
      const saved = await admin.send<Saved>(adminPath + "/save", {
        method: "POST",
        body,
      });
      state.ids.push(saved.id);
      await save();
      if (!page.draft)
        await admin.send(adminPath + "/publish", {
          method: "POST",
          body: saved,
        });
      log((page.draft ? "Draft: " : "Published: ") + page.title);
    }
  },
  cleanup: async (admin, state, log) => {
    if (!state.ids.length) return;
    const tree = await admin.send<Tree>(adminPath + "/tree");
    for (const { id, version } of tree.items) {
      if (!state.ids.includes(id)) continue;
      await admin.send(adminPath + "/delete", {
        method: "POST",
        body: { id, version },
      });
      log("Removed documentation page " + String(id));
    }
  },
});
