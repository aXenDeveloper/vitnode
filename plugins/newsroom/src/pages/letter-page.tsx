import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { EyeSlashIcon, PencilLineIcon } from "@phosphor-icons/react/ssr";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { UserFormat } from "@vitnode/core/components/user-format";
import {
  CONTENT_HIDDEN_HEADER,
  zodContentPublicPerson,
  zodRichTextDocument,
} from "@vitnode/core/content";
import {
  autoTranslateItem,
  AutoTranslateNote,
  AutoTranslateScope,
  loadAutoTranslateSnapshot,
  useAutoTranslation,
} from "@vitnode/core/tanstack/auto-translate";
import { contentPageItem } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import {
  defineRoute,
  type RouteLoadContext,
} from "@vitnode/core/tanstack/plugin-routes";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { letterContentType } from "@/content/letter";
import { manifest } from "@/manifest.gen";

import type { LetterSearch } from "./letter-search";

import { ContentStory } from "./content-story";
import { queryDesk } from "./desk-queries";
import { deskHref, DESKS_HREF } from "./desk-search";
import { LetterActions } from "./letter-actions";
import { useLetterPermissions } from "./letter-list";
import { letterNewHref } from "./letter-search";

const zodLetter = z.object({
  author: zodContentPublicPerson.nullable(),
  desk: z.number(),
  body: zodRichTextDocument,
  id: z.number(),
  publishedAt: z.string().nullable(),
  title: z.string(),
});

const loadLetter = async (
  { locale, queryClient }: RouteLoadContext,
  slug: string,
) => {
  const detail = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "content/letters",
    path: "/{slug}",
    args: { params: { slug: encodeURIComponent(slug) } },
  });

  const item = contentPageItem(
    detail.status === 200 ? zodLetter.parse(await detail.json()) : null,
  );
  // Only the author and moderators get a hidden letter; readers get 404.
  const hidden = detail.headers.get(CONTENT_HIDDEN_HEADER) === "true";

  const [desk, translations] = await Promise.all([
    // Needs `item.desk`, so it cannot start any sooner - but it is the same
    // cached entry the desk page reads, so moving between the two is free.
    queryDesk(queryClient, String(item.desk)).catch(() => null),
    loadAutoTranslateSnapshot(queryClient, {
      items: () => [
        autoTranslateItem(letterContentType.id, item.id, {
          body: item.body,
        }),
      ],
      locale,
    }),
  ]);

  return {
    ...item,
    deskTrail: desk ? [...desk.ancestors, desk.container] : [],
    hidden,
    translations,
  };
};

type LetterPageData = Awaited<ReturnType<typeof loadLetter>>;

/** A desk in the trail: one line of small text, with a 44px tap area on touch. */
const TRAIL_LINK =
  "hover:text-foreground relative transition-colors pointer-coarse:after:absolute pointer-coarse:after:-inset-x-1 pointer-coarse:after:-inset-y-3.5";

export const route = defineRoute<LetterPageData, LetterSearch>({
  load: async ({ context, params }) => await loadLetter(context, params.slug),

  head: ({ loaderData }) => ({ title: loaderData?.title }),

  breadcrumb: ({ loaderData }) => <span>{loaderData.title}</span>,
});

const LetterPage = (
  props: PluginRoutePageProps<LetterPageData, LetterSearch>,
) => (
  <AutoTranslateScope
    initial={props.loaderData.translations}
    // A new store per record: moving to another one starts from its snapshot.
    key={props.loaderData.id}
  >
    <LetterView {...props} />
  </AutoTranslateScope>
);

const LetterView = ({
  loaderData: item,
  navigate,
  search,
}: PluginRoutePageProps<LetterPageData, LetterSearch>) => {
  const t = useTranslations("newsroom.letters.detail");
  const { elementRef, ...translation } = useAutoTranslation({
    contentTypeId: letterContentType.id,
    fields: { body: item.body },
    id: item.id,
  });
  const permissions = useLetterPermissions([item.id]);
  const created = search.created === true;
  const announcedRef = useRef(false);

  useEffect(() => {
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler -- the event happened on the previous page; landing here is all that is left of it
    if (!created || announcedRef.current) return;
    announcedRef.current = true;

    toast.success(t("created.title"), { description: t("created.desc") });
    void navigate({ resetScroll: false, search: {} });
  }, [created, navigate, t]);

  return (
    <ContentStory
      elementRef={elementRef}
      publishedAt={item.publishedAt}
      title={item.title}
    >
      {item.deskTrail.length > 0 ? (
        <nav aria-label={t("desk")}>
          <ol className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm leading-relaxed">
            <li>
              <HrefLink className={TRAIL_LINK} href={DESKS_HREF}>
                {t("desks")}
              </HrefLink>
            </li>
            {item.deskTrail.map(desk => (
              <li className="flex items-center gap-2" key={desk.id}>
                <span aria-hidden="true">/</span>
                <HrefLink className={TRAIL_LINK} href={deskHref(desk.slug)}>
                  {desk.name}
                </HrefLink>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm leading-relaxed">
        {t("posted_by")}
        {item.author ? (
          <UserFormat format link user={item.author} />
        ) : (
          <span>{t("deleted_user")}</span>
        )}
      </p>

      {item.hidden ? (
        <Alert
          icon={<EyeSlashIcon aria-hidden weight="duotone" />}
          variant="warning"
        >
          <AlertTitle>{t("hidden.title")}</AlertTitle>
          <AlertDescription>{t("hidden.desc")}</AlertDescription>
        </Alert>
      ) : null}

      {/* Edit and Report arrive after the page paints, so they go last:
      nothing already on screen moves when they do. */}
      <nav aria-label={t("actions")} className="flex flex-wrap gap-2">
        <HrefLink
          className={buttonVariants({ variant: "ghost" })}
          href={letterNewHref(item.desk)}
        >
          <PencilLineIcon aria-hidden="true" weight="duotone" />
          {t("new")}
        </HrefLink>
        <LetterActions
          can={permissions.of(item.id)}
          id={item.id}
          title={item.title}
        />
      </nav>

      <RichTextContent
        className="text-foreground leading-relaxed text-pretty"
        content={translation.values.body}
      />
      <AutoTranslateNote translation={translation} />
    </ContentStory>
  );
};

export default LetterPage;
