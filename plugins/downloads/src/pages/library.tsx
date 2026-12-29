import { ArrowRightIcon, PackageIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";
import { sharedItemPart } from "@vitnode/core/tanstack/view-transitions";

import { libraryOptions } from "./catalog-data";
import { DownloadLink } from "./edition";
import { License } from "./license";
import { Placeholder, resourceHref, Results, shell, useText } from "./shared";

export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context: { auth, queryClient } }) => {
    await queryClient
      .query(libraryOptions(auth.user.id))
      .catch(() => undefined);
    return undefined;
  },
  head: ({ t }) => ({
    title: t("@vitnode/downloads.ui.library"),
    robots: "noindex, nofollow",
  }),
});

const Library = () => {
  const t = useText();
  const userId = useSessionQuery().data?.user?.id ?? null;
  const query = useQuery(libraryOptions(userId));
  return (
    <section className={shell}>
      <PageTitle
        back={{ href: "/downloads", label: t("back") }}
        desc={t("library_desc")}
        h1={t("library")}
      />
      <Results query={query}>
        {({ items }) =>
          items.length ? (
            items.map(item => (
              <Card key={item.id} render={<article />}>
                <CardPanel>
                  <h2 className="p-4 text-lg font-semibold text-balance sm:px-5">
                    {item.published ? (
                      <HrefLink
                        className="inline-flex max-w-full items-center gap-2 underline-offset-4 hover:underline"
                        href={resourceHref(item.id)}
                      >
                        <PackageIcon
                          aria-hidden
                          className="size-5 shrink-0"
                          weight="duotone"
                        />
                        <span
                          className="wrap-anywhere"
                          {...sharedItemPart(resourceHref(item.id), "title")}
                        >
                          {item.name}
                        </span>
                        <ArrowRightIcon
                          aria-hidden
                          className="size-4 shrink-0 rtl:rotate-180"
                        />
                      </HrefLink>
                    ) : (
                      <span className="wrap-anywhere">{item.name}</span>
                    )}
                  </h2>
                  {item.editions.map(edition => {
                    const release = edition.releases.find(r => r.canDownload);
                    return (
                      <div className="divide-y px-4 sm:px-5" key={edition.id}>
                        <header className="flex flex-wrap items-center justify-between gap-3 py-4">
                          <p className="font-semibold wrap-anywhere">
                            {edition.name} {release?.version}
                          </p>
                          {release && <DownloadLink release={release} />}
                        </header>
                        {edition.grants.map(grant => (
                          <License grant={grant} key={grant.id} />
                        ))}
                      </div>
                    );
                  })}
                </CardPanel>
              </Card>
            ))
          ) : (
            <Placeholder
              description={t("library_empty_desc")}
              title={t("library_empty")}
            >
              <HrefLink
                className={buttonVariants({ variant: "outline" })}
                href="/downloads"
              >
                <PackageIcon aria-hidden weight="duotone" />
                {t("browse")}
              </HrefLink>
            </Placeholder>
          )
        }
      </Results>
    </section>
  );
};
export default Library;
