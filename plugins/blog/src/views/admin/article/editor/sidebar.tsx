import {
  ListChecksIcon,
  MagnifyingGlassIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { ContentFormField } from "@vitnode/core/content/admin-form";
import { lineIcon } from "@vitnode/core/lib/line-icon";
import { ContentAccessEffectiveNotice } from "@vitnode/core/views/admin/views/access/effective-notice";
import { useTranslations } from "use-intl";

import { blogPostContentType } from "@/content/post";
import { manifest } from "@/manifest.gen";

import type { ArticleEditorState } from "./use-article-editor";

import { EditorFrame } from "./frame";
import { CheckMark, ProgressMeter } from "./progress";
import { TranslationChecklist } from "./translate";

const ListChecksLineIcon = lineIcon(ListChecksIcon);

/** Categories (with who can see the article) and authors. */
export const OrganisationFrame = ({
  editor,
}: {
  editor: ArticleEditorState;
}) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor");
  const categoryId = editor.values.categoryId;

  return (
    <EditorFrame icon={TreeStructureIcon} title={t("organisation.title")}>
      <div className="flex flex-col gap-2">
        <ContentFormField name="categoryId" />
        <ContentAccessEffectiveNotice
          permissionModule={blogPostContentType.permissionModule}
          pluginId={manifest.id}
          scopeIds={
            Array.isArray(categoryId)
              ? categoryId.filter(
                  (id): id is number | string =>
                    typeof id === "number" || typeof id === "string",
                )
              : []
          }
        />
      </div>
      <ContentFormField name="authorId" />
    </EditorFrame>
  );
};

/** What a published article usually needs, with the SEO sheet one click away. */
const ReadinessFrame = ({ editor }: { editor: ArticleEditorState }) => {
  const t = useTranslations("@vitnode/blog.admin.article.editor");
  const rows = [
    { id: "url", label: t("seo.rows.url"), ok: editor.slugOk },
    ...editor.checks.map(check => ({
      id: check.id,
      label: t(`publish.checks.${check.id}`),
      ok: check.ok,
    })),
  ];
  const done = rows.filter(row => row.ok).length;

  return (
    <EditorFrame
      action={
        <span className="text-muted-foreground text-sm tabular-nums">
          {done}/{rows.length}
        </span>
      }
      icon={ListChecksLineIcon}
      panelClassName="gap-3"
      title={t("publish.title")}
    >
      <ProgressMeter done={done} total={rows.length} />
      <ul className="flex flex-col gap-2.5">
        {rows.map(row => (
          <li
            className="flex items-center gap-2.5 text-sm leading-relaxed"
            key={row.id}
          >
            <CheckMark ok={row.ok} />
            <span
              className={
                row.ok
                  ? "text-muted-foreground transition-colors duration-200"
                  : "text-foreground transition-colors duration-200"
              }
            >
              {row.label}
            </span>
            <span className="sr-only">
              {row.ok ? t("seo.done") : t("seo.needs_work")}
            </span>
          </li>
        ))}
      </ul>
      <Button
        className="w-full"
        onClick={() => {
          editor.setSheet("seo");
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        <MagnifyingGlassIcon aria-hidden weight="duotone" />
        {t("seo.title")}
      </Button>
    </EditorFrame>
  );
};

/** The translation checklist while translating, publish readiness otherwise. */
export const StatusFrame = ({ editor }: { editor: ArticleEditorState }) =>
  editor.target ? (
    <TranslationChecklist editor={editor} to={editor.target} />
  ) : (
    <ReadinessFrame editor={editor} />
  );
