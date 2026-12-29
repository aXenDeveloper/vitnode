import type { ContentFormLayoutProps } from "@vitnode/core/lib/plugin";

import { Card, CardHeader, CardPanel } from "@vitnode/core/components/ui/card";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useContentForm } from "@vitnode/core/content/admin-form";
import React from "react";
import { useTranslations } from "use-intl";

const loadArticleEditor = async () => await import("./editor/article-editor");

const ArticleEditor = React.lazy(async () =>
  loadArticleEditor().then(module => ({ default: module.ArticleEditor })),
);

const FieldSkeleton = ({
  control,
  label,
}: {
  control: string;
  label: string;
}) => (
  <div className="flex flex-col gap-2">
    <Skeleton className={label} />
    <Skeleton className={control} />
  </div>
);

/** A Card with a skeleton title, shaped like the editor's sections. */
const FrameSkeleton = ({
  children,
  desc = false,
}: {
  children: React.ReactNode;
  desc?: boolean;
}) => (
  <Card variant="secondary">
    <CardHeader>
      <div className="flex flex-col gap-1.5">
        <Skeleton className="h-5 w-32" />
        {desc ? <Skeleton className="h-4 w-44" /> : null}
      </div>
    </CardHeader>
    <CardPanel>{children}</CardPanel>
  </Card>
);

/** Matches the editor's layout, so nothing jumps when it loads. */
const ArticleEditorSkeleton = () => {
  const t = useTranslations("core.global");
  const { fieldNames, markHeaderRendered, markRendered, mode, skeleton } =
    useContentForm();
  const creating = mode === "create";

  markHeaderRendered?.();
  if (!skeleton) for (const name of fieldNames) markRendered?.(name);

  React.useEffect(() => {
    void loadArticleEditor();
  }, []);

  return (
    <div
      aria-busy="true"
      className="@container/article-editor flex flex-col gap-6"
    >
      <span className="sr-only" role="status">
        {t("loading")}
      </span>

      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-56 sm:h-9" />
          <Skeleton className="h-5 w-40" />
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 @md/article-editor:w-auto">
          <Skeleton className="h-9 w-full @md/article-editor:w-44" />
          <Skeleton className="h-9 w-full @md/article-editor:w-24" />
          {creating ? (
            <>
              <Skeleton className="h-9 w-full @md/article-editor:w-32" />
              <Skeleton className="h-9 w-full @md/article-editor:w-24" />
            </>
          ) : (
            <Skeleton className="h-9 w-full @md/article-editor:w-36" />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 @4xl/article-editor:grid-cols-[minmax(0,1fr)_20rem]">
        <FrameSkeleton desc>
          <div className="flex flex-col gap-6 p-4 sm:p-6">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-3 w-56" />
              </div>
              <FieldSkeleton control="h-9 w-full" label="h-4 w-24" />
            </div>
            <div className="flex flex-col gap-3 border-y py-6">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-40" />
              <Skeleton className="h-14 w-full rounded-xl" />
              <FieldSkeleton control="h-9 w-full" label="h-4 w-36" />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-16" />
              <div className="flex flex-col rounded-lg border">
                <div className="flex items-center gap-2 border-b p-2">
                  <Skeleton className="h-8 w-28" />
                  <Skeleton className="h-8 w-48 max-sm:flex-1" />
                </div>
                <div className="flex min-h-96 flex-col gap-3 p-5">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-4/5" />
                </div>
              </div>
            </div>
          </div>
        </FrameSkeleton>

        <div className="flex flex-col gap-4">
          <FrameSkeleton>
            <div className="flex flex-col gap-4 p-4">
              <FieldSkeleton control="h-9 w-full" label="h-4 w-24" />
              <Skeleton className="h-8 w-40" />
              <FieldSkeleton control="h-9 w-full" label="h-4 w-16" />
            </div>
          </FrameSkeleton>
          <FrameSkeleton>
            <div className="flex flex-col gap-3 p-4">
              <Skeleton className="h-1.5 w-full" />
              {["w-16", "w-40", "w-28", "w-44", "w-36", "w-32"].map(width => (
                <div className="flex items-center gap-2.5" key={width}>
                  <Skeleton className="size-5 rounded-full" />
                  <Skeleton className={`h-4 ${width}`} />
                </div>
              ))}
              <Skeleton className="h-8 w-full" />
            </div>
          </FrameSkeleton>
        </div>
      </div>
    </div>
  );
};

/**
 * The blog article's create and edit screen. The editor is lazy-loaded; the
 * skeleton keeps its shape while it loads.
 */
export const BlogArticleFormLayout = ({
  contentTypeId,
  itemId,
}: ContentFormLayoutProps) => {
  const { skeleton } = useContentForm();

  if (skeleton) return <ArticleEditorSkeleton />;

  return (
    <React.Suspense fallback={<ArticleEditorSkeleton />}>
      <ArticleEditor contentTypeId={contentTypeId} itemId={itemId} />
    </React.Suspense>
  );
};
