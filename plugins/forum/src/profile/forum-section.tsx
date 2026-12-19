import type { ProfileExtensionProps } from "@vitnode/core/lib/plugin";

import { ChatIcon, ChatsIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useLocale } from "@vitnode/core/tanstack/i18n";
import { ProfileSidebarSection } from "@vitnode/core/tanstack/profile";
import { searchFacetsQueryOptions } from "@vitnode/core/views/search/search-filters-query";
import { useTranslations } from "use-intl";

import { ForumSectionPending } from "./forum-section-pending";

const ForumSection = ({ user }: ProfileExtensionProps) => {
  const t = useTranslations("@vitnode/forum.profile");
  const locale = useLocale();
  const { data, isPending } = useQuery(
    searchFacetsQueryOptions({
      locale,
      params: { authorIds: String(user.id) },
    }),
  );

  if (isPending) return <ForumSectionPending />;
  const topics = data?.types?.["forum.topic"] ?? 0;
  const posts = data?.types?.["forum.comment"] ?? 0;
  if (topics + posts === 0) return null;

  return (
    <ProfileSidebarSection icon={ChatsIcon} title={t("section")}>
      <ul className="text-muted-foreground flex flex-col gap-1.5 text-sm">
        <li className="flex items-center gap-2 tabular-nums">
          <ChatsIcon
            aria-hidden="true"
            className="size-4 shrink-0"
            weight="duotone"
          />
          {t("topics", { count: topics })}
        </li>
        <li className="flex items-center gap-2 tabular-nums">
          <ChatIcon
            aria-hidden="true"
            className="size-4 shrink-0"
            weight="duotone"
          />
          {t("posts", { count: posts })}
        </li>
      </ul>
    </ProfileSidebarSection>
  );
};

export default ForumSection;
