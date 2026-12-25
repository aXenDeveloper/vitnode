import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";
import { useTranslations } from "use-intl";

import { ChatsSettings } from "@/ui/settings/chats-settings";

export const route = defineAuthenticatedRoute({
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("@vitnode/chats.pages.settings.title"),
  }),
  breadcrumb: false,
});

const SettingsPage = () => {
  const t = useTranslations("@vitnode/chats.pages");

  return (
    <div className="min-w-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6">
      <div className="mx-auto max-w-3xl">
        <PageTitle
          back={{ href: "/chats", label: t("back") }}
          desc={t("settings.desc")}
          h2={t("settings.title")}
        />
        <ChatsSettings />
      </div>
    </div>
  );
};

export default SettingsPage;
