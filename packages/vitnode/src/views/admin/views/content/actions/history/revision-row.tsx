import type { ContentId } from "@vitnode/api/content/ids";
import type {
  ContentRevisionMeta,
  ContentRevisionOperation,
  ContentAnyRevisionSnapshot,
} from "@vitnode/api/content/revisions";

import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ContentFormSpec } from "@/content/admin/spec";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { ActionSwapText } from "@/components/ui/action-swap";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { Skeleton } from "@/components/ui/skeleton";

import { contentErrorKey } from "../../lib/mutation-feedback";
import { contentRevisionQueryOptions } from "../editorial-query";
import { useContentEditorialTransport } from "../editorial-transport";
import { RevisionActor } from "./revision-actor";
import { RevisionDiff } from "./revision-diff";

const MUTED_TONE = {
  badge: "bg-muted text-muted-foreground",
  dot: "bg-muted-foreground/40",
};
const PUBLIC_TONE = {
  badge: `border-primary/40 bg-primary/10 ${FEEDBACK_TONE_TEXT.info}`,
  dot: "bg-primary",
};
const CHANGED_TONE = {
  badge: `border-warn/40 bg-warn/10 ${FEEDBACK_TONE_TEXT.warning}`,
  dot: "bg-warn",
};

const OPERATION_TONES: Record<
  ContentRevisionOperation,
  { badge: string; dot: string }
> = {
  create: {
    badge: `border-success/40 bg-success/10 ${FEEDBACK_TONE_TEXT.success}`,
    dot: "bg-success",
  },
  delete: {
    badge: "border-destructive/40 bg-destructive/10 text-destructive",
    dot: "bg-destructive",
  },
  hide: MUTED_TONE,
  publish: PUBLIC_TONE,
  restore: CHANGED_TONE,
  unhide: PUBLIC_TONE,
  unpublish: MUTED_TONE,
  update: CHANGED_TONE,
};

const OperationBadge = ({
  operation,
}: {
  operation: ContentRevisionOperation;
}) => {
  const t = useTranslations("core.content.history.operations");

  return (
    <Badge className={OPERATION_TONES[operation].badge} variant="outline">
      {t(operation)}
    </Badge>
  );
};

const useRevisionSnapshot = ({
  contentTypeId,
  locale,
  enabled,
  itemId,
  revisionId,
}: {
  contentTypeId: string;
  locale?: string;
  enabled: boolean;
  itemId: ContentId;
  revisionId: null | number | undefined;
}) => {
  const transport = useContentEditorialTransport();

  return useQuery({
    ...contentRevisionQueryOptions({
      contentTypeId,
      locale,
      getRevision: transport.getRevision,
      itemId,
      revisionId: revisionId ?? 0,
    }),
    // Whether this row has been expanded is the row's own state, so it stays
    // here rather than inside the shared query definition.
    enabled: enabled && typeof revisionId === "number",
  });
};

const RevisionRestoreAction = ({
  contentTypeId,
  locale,
  currentVersion,
  id,
  onRestored,
  revision,
  singular,
  title,
}: {
  contentTypeId: string;
  locale?: string;
  currentVersion: number;
  id: ContentId;
  onRestored: () => void;
  revision: ContentRevisionMeta;
  singular: string;
  title: string;
}) => {
  const t = useTranslations("core.content.history");
  const tErrors = useTranslations("core.global.errors");
  const tContentErrors = useTranslations("core.content.errors");
  const transport = useContentEditorialTransport();

  return (
    <ConfirmActionAlertDialog
      description={t.rich("restore.desc", {
        nextVersion: currentVersion + 1,
        title: () => <span className="text-foreground font-bold">{title}</span>,
        version: revision.version,
      })}
      icon={<ArrowCounterClockwiseIcon aria-hidden />}
      onSubmit={async ({ onClose }) => {
        const mutation = await transport.restoreRevision(
          contentTypeId,
          id,
          revision.id,
          currentVersion,
          locale,
        );

        if (mutation.error !== undefined) {
          const errorKey = contentErrorKey(mutation.status, mutation);

          toast.error(tErrors("title"), {
            description: errorKey
              ? tContentErrors(errorKey)
              : tErrors("internal_server_error"),
          });

          return;
        }

        await transport.settled({
          contentTypeId,
          itemId: id,
          scope: "record",
        });

        if (mutation.unchanged) {
          toast.info(t("no_changes"));
          onClose();
          return;
        }

        toast.success(t("restore.success", { name: singular }), {
          description: t("restore.success_desc", {
            version: revision.version,
          }),
        });
        onClose();
        onRestored();
      }}
      textSubmit={t("restore.confirm")}
      title={t("restore.title", { version: revision.version })}
    >
      <Button
        aria-label={t("restore.title", { version: revision.version })}
        size="sm"
        type="button"
        variant="outline"
      >
        <ArrowCounterClockwiseIcon aria-hidden />
        {t("restore.action")}
      </Button>
    </ConfirmActionAlertDialog>
  );
};

const RevisionChangesToggle = ({
  onToggle,
  open,
  version,
}: {
  onToggle: () => void;
  open: boolean;
  version: number;
}) => {
  const t = useTranslations("core.content.history");

  return (
    <Button
      aria-expanded={open}
      aria-label={`${open ? t("hide_changes") : t("show_changes")} · v${version}`}
      onClick={onToggle}
      size="sm"
      type="button"
      variant="ghost"
    >
      <CaretDownIcon
        aria-hidden
        className={cn(
          "transition-transform duration-200 ease-out motion-reduce:transition-none",
          open && "rotate-180",
        )}
      />
      <ActionSwapText value={open ? "hide" : "show"}>
        {open ? t("hide_changes") : t("show_changes")}
      </ActionSwapText>
    </Button>
  );
};

const RevisionChangesBody = ({
  after,
  before,
  failed,
  spec,
}: {
  after: ContentAnyRevisionSnapshot | undefined;
  /** `null` for the first revision; `undefined` while it is not read. */
  before: ContentAnyRevisionSnapshot | null | undefined;
  failed: boolean;
  spec: ContentFormSpec;
}) => {
  const t = useTranslations("core.content.history");

  // The diff needs both halves: without the older one, every field would read
  // as added.
  if (after && before !== undefined) {
    return <RevisionDiff after={after} before={before} spec={spec} />;
  }

  if (failed) {
    return (
      <p className="text-destructive text-sm" role="alert">
        {t("load_failed")}
      </p>
    );
  }

  return (
    <div aria-busy="true" className="flex flex-col gap-2">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-9 w-full" />
    </div>
  );
};

const RevisionComparison = ({
  current,
  earlier,
  previousFailed,
  previousId,
  revision,
  spec,
}: {
  current: ReturnType<typeof useRevisionSnapshot>;
  earlier: ReturnType<typeof useRevisionSnapshot>;
  previousFailed: boolean;
  previousId: null | number | undefined;
  revision: ContentRevisionMeta;
  spec: ContentFormSpec;
}) => {
  const t = useTranslations("core.content.history");
  const errors = useTranslations("core.global.errors");
  const snapshotFailed = current.isError || earlier.isError;

  return (
    <div className="bg-muted/40 animate-in fade-in-0 slide-in-from-top-1 rounded-lg border p-3 duration-150 motion-reduce:animate-none">
      <p className="text-muted-foreground mb-2.5 text-xs wrap-anywhere">
        {t("changed_fields", {
          fields: revision.changedFields.join(", "),
        })}
      </p>

      <RevisionChangesBody
        after={current.data?.revision?.snapshot}
        before={previousId === null ? null : earlier.data?.revision?.snapshot}
        failed={
          snapshotFailed || (previousId === undefined && previousFailed)
        }
        spec={spec}
      />
      {snapshotFailed ? (
        <Button
          className="mt-2"
          isLoading={current.isFetching || earlier.isFetching}
          onClick={() => {
            if (current.isError) void current.refetch();
            if (earlier.isError) void earlier.refetch();
          }}
          size="sm"
          type="button"
          variant="outline"
        >
          <ArrowClockwiseIcon aria-hidden />
          {errors("try_again")}
        </Button>
      ) : null}
    </div>
  );
};

export const RevisionRow = ({
  canRestore,
  contentTypeId,
  locale,
  currentVersion,
  id,
  isCurrent,
  onPreviousNeeded,
  onRestored,
  previousFailed,
  previousId,
  revision,
  singular,
  spec,
  title,
}: {
  canRestore: boolean;
  contentTypeId: string;
  locale?: string;
  currentVersion: number;
  id: ContentId;
  isCurrent: boolean;
  /** Loads the page that holds the older revision. */
  onPreviousNeeded: () => void;
  onRestored: () => void;
  previousFailed: boolean;
  /** `null` for the first revision; `undefined` when it is on the next page. */
  previousId: null | number | undefined;
  revision: ContentRevisionMeta;
  singular: string;
  spec: ContentFormSpec;
  title: string;
}) => {
  const t = useTranslations("core.content.history");
  const [open, setOpen] = React.useState(false);

  const hasChanges = revision.changedFields.length > 0;

  const current = useRevisionSnapshot({
    contentTypeId,
    locale,
    enabled: open,
    itemId: id,
    revisionId: revision.id,
  });
  const earlier = useRevisionSnapshot({
    contentTypeId,
    locale,
    enabled: open,
    itemId: id,
    revisionId: previousId,
  });

  const needsPrevious = open && previousId === undefined;
  const loadPrevious = React.useEffectEvent(onPreviousNeeded);
  React.useEffect(() => {
    // oxlint-disable-next-line react-you-might-not-need-an-effect/no-event-handler -- an open row can also lose its older revision to a refetched timeline
    if (needsPrevious) loadPrevious();
  }, [needsPrevious]);

  return (
    <li className="group/revision flex gap-3">
      <div
        aria-hidden
        className="flex flex-col items-center gap-1.5 self-stretch"
      >
        <span
          className={cn(
            "mt-2.5 size-2.5 shrink-0 rounded-full",
            OPERATION_TONES[revision.operation].dot,
            isCurrent && "ring-ring/20 ring-4",
          )}
        />
        <span className="bg-border w-px flex-1 group-last/revision:hidden" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2 pb-5 group-last/revision:pb-0">
        <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium tabular-nums">
            v{revision.version}
          </span>
          <OperationBadge operation={revision.operation} />
          {isCurrent ? <Badge variant="secondary">{t("current")}</Badge> : null}

          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
            <RevisionActor revision={revision} />
            <span aria-hidden className="text-muted-foreground/40">
              ·
            </span>
            <DateFormat date={revision.createdAt} />
          </span>

          <div className="ms-auto flex flex-wrap items-center justify-end gap-1.5">
            {hasChanges ? (
              <RevisionChangesToggle
                onToggle={() => {
                  setOpen(!open);
                }}
                open={open}
                version={revision.version}
              />
            ) : null}

            {canRestore && !isCurrent ? (
              <RevisionRestoreAction
                contentTypeId={contentTypeId}
                currentVersion={currentVersion}
                id={id}
                locale={locale}
                onRestored={onRestored}
                revision={revision}
                singular={singular}
                title={title}
              />
            ) : null}
          </div>
        </div>

        {!hasChanges ? (
          <p className="text-muted-foreground text-sm">{t("no_changes")}</p>
        ) : open ? (
          <RevisionComparison
            current={current}
            earlier={earlier}
            previousFailed={previousFailed}
            previousId={previousId}
            revision={revision}
            spec={spec}
          />
        ) : null}
      </div>
    </li>
  );
};
