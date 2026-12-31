import type { ProfileExtensionProps } from "@vitnode/core/lib/plugin";

import { ChatsIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import {
  Card,
  CardHeader,
  CardIcon,
  CardTitle,
  CardContent,
} from "@vitnode/core/components/ui/card";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { countFormatter } from "@vitnode/core/components/ui/sliding-number-utils";
import { useLocale } from "@vitnode/core/tanstack/i18n";
import { searchFacetsQueryOptions } from "@vitnode/core/views/search/search-filters-query";
import { useTranslations } from "use-intl";

import { ForumSectionPending } from "./forum-section-pending";

const ForumSection = ({ user }: ProfileExtensionProps) => {
  const t = useTranslations("@vitnode/forum.profile");
  const locale = useLocale();
  const { data, isPending } = useQuery(
    searchFacetsQueryOptions({
      profile: true,
      locale,
      params: { authorIds: String(user.id) },
    }),
  );

  if (isPending) return <ForumSectionPending />;
  const counts = data?.profileTypes ?? data?.types;
  const topics = counts?.["forum.topic"] ?? 0;
  const posts = counts?.["forum.comment"] ?? 0;
  if (topics + posts === 0) return null;

  return (
    <Card
      render={<section aria-label={t("section")} />}
      size="sm"
      variant="secondary"
    >
      <CardHeader>
        <CardIcon className="text-muted-foreground">
          <ChatsIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h2 />}>{t("section")}</CardTitle>
      </CardHeader>
      <div className="grid grid-cols-2 gap-1.5">
        {(["topics", "posts"] as const).map(key => {
          const count = key === "topics" ? topics : posts;
          return (
            <CardContent key={key}>
              <div className="text-muted-foreground flex flex-col-reverse gap-1 text-sm font-medium">
                {t.rich(key, {
                  count,
                  n: () => (
                    <SlidingNumber
                      className="text-foreground text-2xl font-semibold tracking-tight"
                      formatter={countFormatter(locale, true)}
                      value={count}
                    />
                  ),
                })}
              </div>
            </CardContent>
          );
        })}
      </div>
    </Card>
  );
};

export default ForumSection;
