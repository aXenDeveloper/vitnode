import {
  EyeSlashIcon,
  FloppyDiskIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { contentPublicationTransition } from "@vitnode/api/content/publication";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { AutoFormSubmitButton } from "@/components/form/auto-form";
import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";

import { contentNounArgs } from "../content-labels";
import { useContentForm } from "./context";
import { ContentFormPublication } from "./publication-status";
import {
  ContentFormButtonSkeleton,
  ContentFormStatusSkeleton,
} from "./skeleton";
import {
  ContentFormHiddenNotice,
  ContentFormVisibilityToggle,
  useContentFormHidden,
} from "./visibility";

/** "Save as draft", plus "Publish" for an admin who may publish. */
const ContentFormCreateButtons = ({
  canPublish,
  compact,
}: {
  canPublish: boolean;
  compact: boolean;
}) => {
  const tContent = useTranslations("core.content");

  return (
    <>
      <AutoFormSubmitButton
        intent="draft"
        variant={canPublish ? "outline" : "default"}
      >
        <FloppyDiskIcon aria-hidden weight="duotone" />
        <span className={compact && canPublish ? "max-sm:sr-only" : undefined}>
          {tContent("create.save_draft")}
        </span>
      </AutoFormSubmitButton>
      {canPublish ? (
        <AutoFormSubmitButton intent="publish">
          <PaperPlaneTiltIcon aria-hidden weight="duotone" />
          {tContent("create.publish")}
        </AutoFormSubmitButton>
      ) : null}
    </>
  );
};

export const ContentFormSubmit = ({
  compact = false,
  label,
  withPublicationToggle = true,
  withVisibilityToggle = true,
}: {
  /**
   * Below `sm`, the secondary "Save as draft" shows only its icon (the label
   * stays for screen readers). The primary button always keeps its label.
   */
  compact?: boolean;
  label?: React.ReactNode;
  withPublicationToggle?: boolean;
  withVisibilityToggle?: boolean;
}) => {
  const tContent = useTranslations("core.content");
  const { mode, publication, singular, skeleton } = useContentForm();

  if (skeleton) {
    return (
      <>
        {publication.enabled ? <ContentFormButtonSkeleton /> : null}
        <ContentFormButtonSkeleton />
      </>
    );
  }

  if (mode === "create" && publication.enabled) {
    return (
      <ContentFormCreateButtons
        canPublish={publication.canPublish}
        compact={compact}
      />
    );
  }

  return (
    <>
      {mode === "edit" && withVisibilityToggle ? (
        <ContentFormVisibilityToggle />
      ) : null}
      {mode === "edit" && withPublicationToggle ? (
        <ContentFormPublicationToggle />
      ) : null}
      <AutoFormSubmitButton>
        <FloppyDiskIcon aria-hidden weight="duotone" />
        {label ??
          tContent(
            mode === "create" ? "create.submit" : "edit.submit",
            contentNounArgs(singular),
          )}
      </AutoFormSubmitButton>
    </>
  );
};

const ContentFormPublicationToggle = () => {
  const tContent = useTranslations("core.content");
  const { publication, singular, title } = useContentForm();
  const hidden = useContentFormHidden();
  const { canPublish, enabled, status, transition } = publication;

  if (!enabled || !canPublish || !transition) return null;

  const { action, destructive: published } =
    contentPublicationTransition(status);
  const Icon = published ? EyeSlashIcon : PaperPlaneTiltIcon;
  const description = tContent(`${action}.desc`);

  return (
    <ConfirmActionAlertDialog
      description={
        hidden && action === "publish" ? (
          <>
            {description} {tContent("visibility.publish_note")}
          </>
        ) : (
          description
        )
      }
      icon={<Icon aria-hidden weight="duotone" />}
      onSubmit={async ({ onClose }) => {
        if (await transition(action)) onClose();
      }}
      submitVariant={published ? "destructive" : "default"}
      textSubmit={tContent(`${action}.confirm`, contentNounArgs(singular))}
      title={tContent(`${action}.title`, { title: title ?? singular })}
    >
      <Button type="button" variant="outline">
        <ActionSwapIcon value={action}>
          <Icon aria-hidden weight="duotone" />
        </ActionSwapIcon>
        <ActionSwapText value={action}>
          {tContent(published ? "edit.unpublish" : "edit.publish")}
        </ActionSwapText>
      </Button>
    </ConfirmActionAlertDialog>
  );
};

/** Renders one field's generated (or registered custom) input where a custom layout places it. */
export const ContentFormField = ({ name }: { name: string }) => {
  const { fields, markRendered } = useContentForm();

  markRendered?.(name);

  return <>{fields[name] ?? null}</>;
};

/**
 * Renders every form field, in order, except those in `exclude` - typically
 * the ones a custom layout already placed with `<ContentFormField>`.
 */
export const ContentFormRemainingFields = ({
  exclude = [],
}: {
  exclude?: readonly string[];
}) => {
  const { fieldNames, fields, markRendered } = useContentForm();
  const skip = new Set(exclude);
  const remaining = fieldNames.filter(name => !skip.has(name));

  for (const name of remaining) markRendered?.(name);

  return (
    <>
      {remaining.map(name => (
        <React.Fragment key={name}>{fields[name]}</React.Fragment>
      ))}
    </>
  );
};

/** The record's publication (and hidden) status. Renders nothing on create or without `publication`. */
export const ContentFormStatus = () => {
  const { mode, publication, skeleton, visibility } = useContentForm();

  if (!publication.enabled || mode === "create") return null;

  if (skeleton) return <ContentFormStatusSkeleton />;

  return (
    <div className="flex flex-col gap-2">
      <ContentFormPublication
        hiddenAt={visibility?.enabled ? visibility.hiddenAt : undefined}
        publishedAt={publication.publishedAt}
        status={publication.status}
      />
      <ContentFormHiddenNotice />
    </div>
  );
};

/**
 * The form's submit buttons - "Save draft", plus "Publish" when the user may
 * publish, when creating a record with publication; one submit button
 * (`submitLabel`) otherwise - after
 * any `children` and an optional cancel link. When editing, the visibility and
 * publication toggles render beside it unless turned off.
 */
export const ContentFormActions = ({
  cancelHref,
  children,
  className,
  submitLabel,
  withPublicationToggle,
  withVisibilityToggle,
  ...props
}: React.ComponentProps<"div"> & {
  cancelHref?: string;
  submitLabel?: React.ReactNode;
  withPublicationToggle?: boolean;
  withVisibilityToggle?: boolean;
}) => {
  const t = useTranslations("core.global");

  return (
    <div
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    >
      {children}
      {cancelHref ? (
        <Button
          nativeButton={false}
          render={<Link data-page-transition="back" to={cancelHref} />}
          variant="ghost"
        >
          {t("cancel")}
        </Button>
      ) : null}
      <ContentFormSubmit
        label={submitLabel}
        withPublicationToggle={withPublicationToggle}
        withVisibilityToggle={withVisibilityToggle}
      />
    </div>
  );
};
