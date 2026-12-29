import { useRouter } from "@tanstack/react-router";
import React from "react";

import { PageTitle } from "@/components/ui/page-title";
import { SearchControlsContent } from "@/views/search/search-controls-content";
import {
  normalizeSearchTags,
  normalizeSearchTerm,
} from "@/views/search/search-params";

import type { SearchRouteData } from "./search-route";

import { useLocale } from "../i18n/locale";
import { RouteMessages } from "../i18n/route-messages";
import { feedQueryOptions } from "./feed";
import { SEARCH_NAMESPACES } from "./search-route";

const replaceSearchInUrl = (term: string) => {
  const url = new URL(window.location.href);
  if (term) url.searchParams.set("search", term);
  else url.searchParams.delete("search");

  if (url.href !== window.location.href) {
    window.history.replaceState(window.history.state, "", url);
  }
};

/** The current URL with `tags` set to `slugs` (or removed), as an href. */
const hrefWithTags = (slugs: readonly string[]): string => {
  const url = new URL(window.location.href);
  if (slugs.length > 0) url.searchParams.set("tags", slugs.join(","));
  else url.searchParams.delete("tags");

  return `${url.pathname}${url.search.replaceAll("%2C", ",")}${url.hash}`;
};

export const SearchRouteContent = ({
  description,
  params,
  title,
}: SearchRouteData) => {
  const locale = useLocale();
  const router = useRouter();
  const term = params.search ?? "";
  // The controls own the typed term and write it to the URL themselves, so a
  // URL that only echoes it back (after a tag change navigates) must not reset
  // them. A term the controls did not type - the header search, back/forward
  // to another term - starts them over.
  // `params` still holds the old term until the loader finishes, so only a
  // change of the URL's term counts.
  const [appliedTerm, setAppliedTerm] = React.useState(term);
  const [urlTerm, setUrlTerm] = React.useState(term);
  const [generation, setGeneration] = React.useState(0);
  if (term !== urlTerm) {
    setUrlTerm(term);
    if (term !== appliedTerm) {
      setAppliedTerm(term);
      setGeneration(value => value + 1);
    }
  }

  return (
    <RouteMessages namespaces={SEARCH_NAMESPACES}>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-4 pb-24 wrap-anywhere md:pt-8">
        <PageTitle
          className="mb-0 [&_h1]:text-2xl"
          desc={description}
          h1={title}
        />

        <SearchControlsContent
          defaultParams={params}
          feedQuery={feedParams =>
            feedQueryOptions({ locale, params: feedParams })
          }
          key={generation}
          onSearchChange={next => {
            setAppliedTerm(normalizeSearchTerm(next) ?? "");
            replaceSearchInUrl(next);
          }}
          // Tags live in the URL: a shared link, back/forward and "clear all"
          // all go through navigation, and every change starts a new first page.
          onTagsChange={(slugs, { replace }) => {
            void router.navigate({ href: hrefWithTags(slugs), replace });
          }}
          tags={normalizeSearchTags(params.tags)}
          variant="timeline"
        />
      </div>
    </RouteMessages>
  );
};
