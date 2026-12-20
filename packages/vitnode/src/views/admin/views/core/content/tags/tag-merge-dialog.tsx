import {
  ArrowRightIcon,
  GitMergeIcon,
  HashIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  StackIcon,
  TagIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useDebounce } from "use-debounce";
import { useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

import type { AdminTag } from "./tags-api";

import {
  adminTagMergePreviewQueryOptions,
  adminTagsQueryOptions,
  mergeAdminTag,
} from "./tags-api";

const TagTile = ({
  caption,
  label,
  slug,
  tone,
  usage,
}: {
  caption: string;
  label: string;
  slug: string;
  tone: "source" | "target";
  usage: number;
}) => {
  const t = useTranslations("admin.content.tags.merge");

  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col gap-1 rounded-lg border p-3",
        tone === "target" ? "bg-card" : "bg-muted/50",
      )}
    >
      <span className="text-muted-foreground text-xs font-medium">
        {caption}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 font-medium">
        <HashIcon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0"
          weight="duotone"
        />
        <span className="truncate">{label}</span>
      </span>
      <span className="text-muted-foreground truncate font-mono text-xs">
        /search?tags={slug}
      </span>
      <span className="text-muted-foreground text-sm tabular-nums">
        {t("records", { count: usage })}
      </span>
    </div>
  );
};

/**
 * Merge one tag into another: pick the destination, read what changes for the
 * records carrying either, confirm. Lazy-loaded into the tags screen's dialog.
 */
export const TagMergeDialogBody = ({
  adminUserId,
  onMerged,
  source,
}: {
  adminUserId: AdminIdentity;
  onMerged: () => Promise<void> | void;
  source: AdminTag;
}) => {
  const t = useTranslations("admin.content.tags.merge");
  const [term, setTerm] = React.useState("");
  const [targetId, setTargetId] = React.useState<null | number>(null);
  const [merging, setMerging] = React.useState(false);
  const [search] = useDebounce(term.trim(), 250);
  const candidates = useQuery(
    adminTagsQueryOptions(adminUserId, {
      page: 1,
      search: search === "" ? undefined : search,
      status: "active",
    }),
  );
  const preview = useQuery(
    adminTagMergePreviewQueryOptions(adminUserId, { id: source.id, targetId }),
  );
  const options = (candidates.data?.tags ?? []).filter(
    tag => tag.id !== source.id,
  );

  const merge = async () => {
    if (targetId === null) return;
    setMerging(true);
    const result = await mergeAdminTag(source.id, targetId);
    setMerging(false);
    if ("error" in result) {
      toast.error(t("error"), {
        description:
          result.error.status === 409 ? t("conflict") : t("error_desc"),
      });

      return;
    }
    toast.success(t("success"), {
      description: t("success_desc", {
        source: source.label,
        target: preview.data?.target.label ?? "",
      }),
    });
    await onMerged();
  };

  const data = preview.data;
  const moving = data ? data.source.usage - data.overlap : 0;

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-balance">
          {t("title", { label: source.label })}
        </DialogTitle>
        <DialogDescription className="leading-relaxed text-pretty">
          {t("desc")}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4">
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="text-foreground mb-2 text-sm font-medium">
            {t("target_label")}
          </legend>
          <label className="border-input bg-card relative flex items-center rounded-md border shadow-xs">
            <span className="sr-only">{t("target_search")}</span>
            <MagnifyingGlassIcon
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute start-3 size-4"
              weight="duotone"
            />
            <input
              autoComplete="off"
              className="h-9 w-full bg-transparent ps-9 pe-3 text-base outline-none md:text-sm"
              onChange={event => setTerm(event.target.value)}
              placeholder={t("target_search")}
              spellCheck={false}
              type="search"
              value={term}
            />
          </label>
          <div
            aria-busy={candidates.isFetching}
            className="flex max-h-40 min-h-20 flex-col gap-0.5 overflow-y-auto rounded-md border p-1"
            role="radiogroup"
          >
            {candidates.isPending ? (
              <>
                <Skeleton className="h-8 rounded-md" />
                <Skeleton className="h-8 rounded-md" />
              </>
            ) : options.length === 0 ? (
              <p className="text-muted-foreground px-2 py-3 text-sm">
                {t("target_none")}
              </p>
            ) : (
              options.map(tag => (
                <button
                  aria-checked={tag.id === targetId}
                  className="hover:bg-muted focus-visible:bg-muted aria-checked:bg-muted flex min-h-8 items-center gap-2 rounded-md px-2 text-start text-sm focus-visible:outline-none"
                  key={tag.id}
                  onClick={() => setTargetId(tag.id)}
                  role="radio"
                  type="button"
                >
                  <HashIcon
                    aria-hidden="true"
                    className="text-muted-foreground size-4 shrink-0"
                    weight="duotone"
                  />
                  <span className="min-w-0 flex-1 truncate">{tag.label}</span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {t("records", { count: tag.usage })}
                  </span>
                </button>
              ))
            )}
          </div>
        </fieldset>

        <section
          aria-busy={preview.isFetching}
          aria-label={t("preview_label")}
          className="flex min-h-56 flex-col gap-3"
        >
          {targetId === null ? (
            <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm leading-relaxed">
              <TagIcon aria-hidden="true" className="size-5" weight="duotone" />
              {t("pick_target")}
            </div>
          ) : !data ? (
            <Skeleton className="h-56 rounded-lg" />
          ) : (
            <>
              <div className="flex items-stretch gap-2">
                <TagTile
                  caption={t("source")}
                  label={data.source.label}
                  slug={data.source.slug}
                  tone="source"
                  usage={data.source.usage}
                />
                <span className="text-muted-foreground flex shrink-0 items-center">
                  <ArrowRightIcon
                    aria-hidden="true"
                    className="size-5 rtl:rotate-180"
                  />
                </span>
                <TagTile
                  caption={t("target")}
                  label={data.target.label}
                  slug={data.target.slug}
                  tone="target"
                  usage={data.target.usage}
                />
              </div>
              <ul className="flex flex-col gap-2 text-sm leading-relaxed">
                <li className="flex items-start gap-2">
                  <GitMergeIcon
                    aria-hidden="true"
                    className="text-muted-foreground mt-0.5 size-4 shrink-0"
                    weight="duotone"
                  />
                  {t("impact_move", {
                    count: moving,
                    target: data.target.label,
                  })}
                </li>
                <li className="flex items-start gap-2">
                  <StackIcon
                    aria-hidden="true"
                    className="text-muted-foreground mt-0.5 size-4 shrink-0"
                    weight="duotone"
                  />
                  {t("impact_overlap", { count: data.overlap })}
                </li>
                <li className="flex items-start gap-2">
                  <TagIcon
                    aria-hidden="true"
                    className="text-muted-foreground mt-0.5 size-4 shrink-0"
                    weight="duotone"
                  />
                  {t("impact_result", {
                    count: data.result,
                    target: data.target.label,
                  })}
                </li>
                <li className="flex items-start gap-2">
                  <LinkIcon
                    aria-hidden="true"
                    className="text-muted-foreground mt-0.5 size-4 shrink-0"
                  />
                  {t("impact_links", {
                    source: data.source.slug,
                    target: data.target.slug,
                  })}
                </li>
              </ul>
            </>
          )}
        </section>
      </div>

      <DialogFooter>
        <DialogClose render={<Button disabled={merging} variant="outline" />}>
          {t("cancel")}
        </DialogClose>
        <Button
          disabled={targetId === null || !data}
          isLoading={merging}
          onClick={() => void merge()}
        >
          <GitMergeIcon aria-hidden="true" weight="duotone" />
          {t("confirm")}
        </Button>
      </DialogFooter>
    </>
  );
};

export default TagMergeDialogBody;
