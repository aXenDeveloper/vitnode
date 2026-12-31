import type { PageOptions } from "./content-pages";

/** One permissions query per batch, and comments only on an opened post. */
export const feedPermissions = (module: string) => `
  const permissions = useContentPermissions({
    ids: page.edges.map(item => item.id),
    queryKey: [manifest.id, "${module}"],
    fetch: async ids => {
      const response = await fetcher({
        plugin: manifest.id, method: "get", module: "${module}", path: "/permissions",
        args: { query: { ids: ids.join(",") } },
      });
      if (response.status !== 200) throw new Error("Loading permissions failed.");

      return await response.json();
    },
  });
`;

export const feedItem = `<FeedCard
            item={item}
            permission={permissions.of(item.id)}
            onHidden={() => {
              setSnapshot(current => {
                const prior = current?.base === loaderData ? current.page : loaderData;

                return {
                  base: loaderData,
                  page: { ...prior, edges: prior.edges.filter(record => record.id !== item.id) },
                };
              });
            }}
          />`;

export const contentFeedCard = ({
  definition,
  definitionPath,
  fields,
  manifest,
  module,
  namespace,
  path,
  title,
}: PageOptions) => {
  const rich = fields.find(field => field.type === "richText");
  const description = fields.find(field => field.type === "textarea");
  const preview = rich
    ? `{item.${rich.name} != null && <RichTextContent content={zodRichTextDocument.parse(item.${rich.name})} />}`
    : description
      ? `<p className="leading-relaxed whitespace-pre-wrap">{item.${description.name}}</p>`
      : "";

  return `import type { ContentPermissions } from "@vitnode/core/tanstack/content";
import type { FeedItem } from "./list-page";

import { ChatCircleIcon, EyeSlashIcon, PencilSimpleIcon } from "@phosphor-icons/react/ssr";
import { contentTarget } from "@vitnode/api/content/target";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@vitnode/core/components/date-format";
${rich ? 'import { RichTextContent } from "@vitnode/core/components/rich-text";' : ""}
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { UserFormat } from "@vitnode/core/components/user-format";
import { parseContentIdOf${rich ? ", zodRichTextDocument" : ""} } from "@vitnode/core/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { ReportButton } from "@vitnode/core/tanstack/moderation";
import { ReactionBar } from "@vitnode/core/tanstack/reactions";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ${definition} } from "${definitionPath}";
import { manifest } from "${manifest}";

const Comments = lazy(async () => ({ default: (await import("./details-page")).Comments }));

interface FeedCardProps {
  item: FeedItem;
  onHidden: () => void;
  permission: ContentPermissions;
}

export const FeedCard = ({ item, onHidden, permission }: FeedCardProps) => {
  const t = useTranslations("${namespace}.pages");
  const [open, setOpen] = useState(false);
  const target = contentTarget(manifest.id, ${definition}, item.id);
  const hide = async (close: () => void) => {
    try {
      const id = parseContentIdOf(${definition}, String(item.id));
      if (id === null) throw new Error("Invalid id");
      const response = await fetcher({
        plugin: manifest.id, module: "${module}", method: "post", path: "/{id}/hide",
        args: { params: { id }, body: {} },
      });
      if (response.status !== 200) throw new Error("Hide failed");
    } catch {
      toast.error(t("hide_error"));
      return;
    }
    close();
    onHidden();
    toast.success(t("hidden"));
  };

  return (
    <article className="flex min-w-0 flex-col gap-3">
      <header className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
        {item.author ? <UserFormat format link user={item.author} /> : t("deleted_user")}
        {item.publishedAt && <time dateTime={item.publishedAt}><DateFormat date={item.publishedAt} /></time>}
      </header>
      <h2 className="text-lg font-medium text-balance">
        <HrefLink className="underline-offset-4 hover:underline" href={"${path}/" + encodeURIComponent(item.slug)}>{item.${title}}</HrefLink>
      </h2>
      ${preview}
      <footer className="flex flex-wrap items-center gap-2">
        <ReactionBar target={target} />
        <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(value => !value)}>
          <ChatCircleIcon aria-hidden weight="duotone" />{t("comments")}
        </Button>
        {permission.canEdit && <HrefLink className={buttonVariants({ variant: "ghost" })} href={"${path}/" + item.id + "/edit"}>
          <PencilSimpleIcon aria-hidden weight="duotone" />{t("edit")}
        </HrefLink>}
        {permission.canReport && <ReportButton target={target} preview={{ title: item.${title} }} typeLabel={t("post")} />}
        {permission.canHide && <ConfirmActionAlertDialog
          title={t("hide_title", { title: item.${title} })}
          description={t("hide_description")}
          textSubmit={t("hide")}
          onSubmit={async ({ onClose }) => await hide(onClose)}
        >
          <Button variant="outline"><EyeSlashIcon aria-hidden weight="duotone" />{t("hide")}</Button>
        </ConfirmActionAlertDialog>}
      </footer>
      {open && <Suspense fallback={<p role="status">{t("loading_comments")}</p>}>
        <Comments root={item.id} />
      </Suspense>}
    </article>
  );
};
`;
};
