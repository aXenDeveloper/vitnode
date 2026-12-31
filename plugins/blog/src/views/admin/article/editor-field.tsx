import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { ContentFormFieldSkeleton } from "@vitnode/core/content/admin-form";
import React from "react";
import { useTranslations } from "use-intl";

const AutoFormEditor = React.lazy(
  async () =>
    await import("@vitnode/core/components/form/fields/editor").then(mod => ({
      default: mod.AutoFormEditor,
    })),
);

export const BlogArticleEditorField = (props: ItemAutoFormComponentProps) => {
  const t = useTranslations("@vitnode/blog.admin.article");

  return (
    <React.Suspense fallback={<ContentFormFieldSkeleton control="editor" />}>
      <AutoFormEditor
        profile="article"
        // The toolbar sticks under the editor's compact header bar.
        className="[&_.ProseMirror]:min-h-[50dvh] [&_.ProseMirror]:leading-relaxed [&>:first-child]:top-20"
        disableScroll
        format="json"
        label={t("content.label")}
        uploads={{
          contentType: "blog.post",
          files: true,
          session: "admin",
          videos: true,
        }}
        {...props}
      />
    </React.Suspense>
  );
};
