import type { ContentPublicationAction } from "@vitnode/api/content/publication";

import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";

import { contentNounArgs } from "../content-labels";
import { useContentForm } from "./context";
import { useContentFormHidden } from "./visibility";

/** Confirms publishing or unpublishing the record of the surrounding form. */
export const ContentPublicationDialog = ({
  action,
  ...props
}: Pick<
  React.ComponentProps<typeof ConfirmActionAlertDialog>,
  "children" | "finalFocus" | "icon" | "onOpenChange" | "open"
> & {
  action: ContentPublicationAction;
}) => {
  const t = useTranslations("core.content");
  const { publication, singular, title } = useContentForm();
  const hidden = useContentFormHidden();

  return (
    <ConfirmActionAlertDialog
      description={
        <>
          {t(`${action}.desc`)}
          {hidden && action === "publish"
            ? ` ${t("visibility.publish_note")}`
            : null}
        </>
      }
      onSubmit={async ({ onClose }) => {
        if (await publication.transition?.(action)) onClose();
      }}
      submitVariant={action === "unpublish" ? "destructive" : "default"}
      textSubmit={t(`${action}.confirm`, contentNounArgs(singular))}
      title={t(`${action}.title`, { title: title ?? singular })}
      {...props}
    />
  );
};
