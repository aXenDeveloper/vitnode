import type { ContentId } from "@vitnode/api/content/ids";

import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";

import type { ContentPanelProps } from "./content-panel";
import type { ContentPreviewLink } from "./editorial-api";

import { contentErrorKey } from "../lib/mutation-feedback";
import { ContentPanel, ContentPanelSkeleton } from "./content-panel";
import { useContentEditorialTransport } from "./editorial-transport";

const PreviewLink = ({
  contentTypeId,
  id,
}: {
  contentTypeId: string;
  id: ContentId;
}) => {
  const t = useTranslations("core.content.preview");
  const tErrors = useTranslations("core.global.errors");
  const tContentErrors = useTranslations("core.content.errors");
  const transport = useContentEditorialTransport();
  const [preview, setPreview] = React.useState<ContentPreviewLink | null>(null);
  const [error, setError] = React.useState<null | string>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let current = true;

    void transport.createPreview(contentTypeId, id).then(result => {
      if (!current) return;

      if (result.preview) {
        setPreview(result.preview);

        return;
      }

      if (result.status === 503) {
        setError(t("unavailable"));

        return;
      }

      const errorKey = contentErrorKey(result.status);
      setError(
        errorKey ? tContentErrors(errorKey) : tErrors("internal_server_error"),
      );
    });

    return () => {
      current = false;
    };
  }, [attempt, contentTypeId, id, t, tContentErrors, tErrors, transport]);

  if (error !== null) {
    return (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="text-destructive text-sm leading-relaxed text-pretty">
          {error}
        </p>
        <Button
          onClick={() => {
            setError(null);
            setAttempt(current => current + 1);
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden />
          {tErrors("try_again")}
        </Button>
      </div>
    );
  }

  if (!preview) return <ContentPanelSkeleton label={t("loading")} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <input
          aria-label={t("link")}
          className="border-input bg-muted text-muted-foreground min-w-0 flex-1 rounded-md border px-2 py-1 text-base pointer-fine:text-xs"
          readOnly
          value={preview.url}
        />
        <CopyButton aria-label={t("copy")} content={preview.url} size="icon" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground text-xs">
          {t.rich("expires", {
            when: () => <DateFormat date={preview.expiresAt} />,
          })}
        </span>

        <Button
          nativeButton={false}
          render={
            <a href={preview.url} rel="noopener noreferrer" target="_blank">
              <ArrowSquareOutIcon aria-hidden className="size-4" />
              {t("open")}
            </a>
          }
          size="sm"
          variant="outline"
        />
      </div>

      {preview.revisionId === 0 ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          {t("live")}
        </p>
      ) : null}

      <p className="text-muted-foreground text-xs leading-relaxed">
        {t("warning")}
      </p>
    </div>
  );
};

export const PreviewContentPanel = ({
  contentTypeId,
  id,
  title,
  ...panel
}: ContentPanelProps & {
  contentTypeId: string;
  id: ContentId;
  title: string;
}) => {
  const t = useTranslations("core.content.preview");

  return (
    <ContentPanel
      description={t("desc", { title })}
      title={t("title")}
      {...panel}
    >
      <PreviewLink contentTypeId={contentTypeId} id={id} />
    </ContentPanel>
  );
};
