import type { PluginRoutePageProps } from "@/routing";
import type { NewsletterUnsubscribeSearch } from "@/tanstack/newsletter/unsubscribe-route";

import { NewsletterUnsubscribeRouteContent } from "@/tanstack/newsletter/unsubscribe";
import { defineRoute } from "@/tanstack/plugin-routes";

const NewsletterUnsubscribePage = ({
  search,
}: PluginRoutePageProps<undefined, NewsletterUnsubscribeSearch>) => (
  <NewsletterUnsubscribeRouteContent search={search} />
);

export const route = defineRoute<undefined, NewsletterUnsubscribeSearch>({
  head: ({ t }) => ({
    robots: "noindex, nofollow",
    title: t("core.newsletter.unsubscribe.page_title"),
  }),
});

export default NewsletterUnsubscribePage;
