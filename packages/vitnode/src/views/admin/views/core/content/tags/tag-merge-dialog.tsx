import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  GitMergeIcon,
  HashIcon,
  MagnifyingGlassIcon,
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
        <span className="min-w-0 wrap-anywhere">{label}</span>
      </span>
      <span className="text-muted-foreground font-mono text-xs wrap-anywhere">
        /search?tags={slug}
      </span>
      <span className="text-muted-foreground text-sm tabular-nums">
        {t("records", { count: usage })}
      </span>
    </div>
  );
};

const LoadProblem = ({
  isLoading,
  onRetry,
}: {
  isLoading: boolean;
  onRetry: () => void;
}) => {
  const t = useTranslations("core.global.errors");

  return (
    <div className="flex flex-col items-start gap-2 p-2" role="alert">
      <p className="text-destructive text-sm leading-relaxed">
        {t("internal_server_error")}
      </p>
      <Button
        isLoading={isLoading}
        onClick={onRetry}
        size="sm"
        variant="outline"
      >
        <ArrowClockwiseIcon aria-hidden="true" />
        {t("try_again")}
      </Button>
    </div>
  );
};

const MergeTargetPicker = ({
  adminUserId,
  disabled,
  onSelect,
  sourceId,
  targetId,
}: {
  adminUserId: AdminIdentity;
  disabled: boolean;
  onSelect: (id: null | number) => void;
  sourceId: number;
  targetId: null | number;
}) => {
  const t = useTranslations("admin.content.tags.merge");
  const [term, setTerm] = React.useState("");
  const [search] = useDebounce(term.trim(), 250);
  const candidates = useQuery(
    adminTagsQueryOptions(adminUserId, {
      page: 1,
      search: search === "" ? undefined : search,
      status: "active",
    }),
  );
  const options = (candidates.data?.tags ?? []).filter(
    tag => tag.id !== sourceId,
  );

  const searching = term.trim() !== search;

  return (
    <fieldset className="flex min-w-0 flex-col gap-2" disabled={disabled}>
      <legend className="text-foreground mb-2 text-sm font-medium">
        {t("target_label")}
      </legend>
      <label className="border-input bg-card has-focus-visible:border-ring has-focus-visible:ring-ring/50 relative flex items-center rounded-md border shadow-xs transition-[border-color,box-shadow] has-focus-visible:ring-3">
        <span className="sr-only">{t("target_search")}</span>
        <MagnifyingGlassIcon
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute start-3 size-4"
          weight="duotone"
        />
        <input
          autoComplete="off"
          className="h-9 w-full bg-transparent ps-9 pe-3 text-base outline-none md:text-sm pointer-coarse:min-h-11"
          onChange={event => {
            setTerm(event.target.value);
            onSelect(null);
          }}
          placeholder={t("target_search")}
          spellCheck={false}
          type="search"
          value={term}
        />
      </label>
      <div
        aria-busy={searching || candidates.isFetching}
        className="flex max-h-40 min-h-20 flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-md border p-1"
      >
        {searching || candidates.isPending ? (
          <>
            <Skeleton className="h-8 rounded-md" />
            <Skeleton className="h-8 rounded-md" />
          </>
        ) : candidates.isError ? (
          <LoadProblem
            isLoading={candidates.isFetching}
            onRetry={() => void candidates.refetch()}
          />
        ) : options.length === 0 ? (
          <p className="text-muted-foreground px-2 py-3 text-sm" role="status">
            {t("target_none")}
          </p>
        ) : (
          options.map(tag => (
            <button
              aria-pressed={tag.id === targetId}
              className="hover:bg-muted aria-pressed:bg-muted focus-visible:ring-ring/50 flex min-h-8 shrink-0 items-center gap-2 rounded-md px-2 py-1 text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-inset pointer-coarse:min-h-11"
              key={tag.id}
              onClick={() => onSelect(tag.id)}
              type="button"
            >
              <HashIcon
                aria-hidden="true"
                className="text-muted-foreground size-4 shrink-0"
                weight="duotone"
              />
              <span className="min-w-0 flex-1 wrap-anywhere">{tag.label}</span>
              <span className="text-muted-foreground text-xs tabular-nums">
                {t("records", { count: tag.usage })}
              </span>
            </button>
          ))
        )}
      </div>
    </fieldset>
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
  const [targetId, setTargetId] = React.useState<null | number>(null);
  const [merging, setMerging] = React.useState(false);
  const preview = useQuery(
    adminTagMergePreviewQueryOptions(adminUserId, { id: source.id, targetId }),
  );
  const canMerge = preview.isSuccess && !preview.isFetching && !merging;

  const merge = async () => {
    if (targetId === null || !canMerge) return;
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

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-balance wrap-anywhere">
          {t("title", { label: source.label })}
        </DialogTitle>
        <DialogDescription className="leading-relaxed text-pretty">
          {t("desc")}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4">
        <MergeTargetPicker
          adminUserId={adminUserId}
          disabled={merging}
          onSelect={setTargetId}
          sourceId={source.id}
          targetId={targetId}
        />

        <section
          aria-busy={preview.isFetching}
          aria-label={t("preview_label")}
          aria-live="polite"
          className="flex min-h-28.5 flex-col"
        >
          {targetId === null ? (
            <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm leading-relaxed">
              <TagIcon aria-hidden="true" className="size-5" weight="duotone" />
              {t("pick_target")}
            </div>
          ) : preview.isError ? (
            <LoadProblem
              isLoading={preview.isFetching}
              onRetry={() => void preview.refetch()}
            />
          ) : !data ? (
            <Skeleton className="flex-1 rounded-lg" />
          ) : (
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
          )}
        </section>
      </div>

      <DialogFooter>
        <DialogClose render={<Button disabled={merging} variant="outline" />}>
          {t("cancel")}
        </DialogClose>
        <Button
          disabled={targetId === null || !canMerge}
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
