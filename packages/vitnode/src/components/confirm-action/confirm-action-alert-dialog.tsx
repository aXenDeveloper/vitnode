import { WarningCircleIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../ui/alert-dialog";
import { ContentConfirmAction } from "./content";

/**
 * Asks for confirmation before a destructive action, such as a delete. The
 * `children` element opens it; omit it to control the dialog with `open` and
 * `onOpenChange`.
 *
 * `onSubmit` runs as a form action, with the confirm button spinning until it
 * settles; call its `onClose` to close the dialog after success.
 *
 * Always pass `title`, naming the action and the thing, and a `textSubmit` that
 * repeats its verb. Without them the dialog falls back to generic text.
 *
 * @example
 * ```tsx
 * <ConfirmActionAlertDialog
 *   description="Its comments go with it. You can’t undo this."
 *   onSubmit={async ({ onClose }) => {
 *     await deletePost(post.id);
 *     onClose();
 *   }}
 *   textSubmit="Delete post"
 *   title={`Delete “${post.title}”?`}
 * >
 *   <Button variant="destructive">Delete post</Button>
 * </ConfirmActionAlertDialog>
 * ```
 */
export const ConfirmActionAlertDialog = ({
  children,
  title,
  description,
  finalFocus,
  icon,
  submitVariant = "destructive",
  textSubmit,
  onSubmit,
  ...props
}: Omit<React.ComponentProps<typeof AlertDialog>, "children"> &
  React.ComponentProps<typeof ContentConfirmAction> & {
    children?: React.ReactElement;
    description?: React.ReactNode;
    finalFocus?: React.ComponentProps<typeof AlertDialogContent>["finalFocus"];
    /** Decorative icon above the title. Defaults to a warning symbol. */
    icon?: React.ReactNode;
    title?: React.ReactNode;
  }) => {
  const t = useTranslations("core.global.confirm_action");

  return (
    <AlertDialog {...props}>
      {children ? <AlertDialogTrigger render={children} /> : null}

      <AlertDialogContent
        finalFocus={finalFocus}
        footer={
          <ContentConfirmAction
            onSubmit={onSubmit}
            submitVariant={submitVariant}
            textSubmit={textSubmit}
          />
        }
        size="sm"
      >
        <AlertDialogHeader>
          <AlertDialogMedia
            aria-hidden
            className={
              submitVariant === "destructive" ? "text-destructive" : undefined
            }
          >
            {icon ?? <WarningCircleIcon aria-hidden weight="duotone" />}
          </AlertDialogMedia>
          <AlertDialogTitle>{title ?? t("title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {description ?? t("desc")}
          </AlertDialogDescription>
        </AlertDialogHeader>
      </AlertDialogContent>
    </AlertDialog>
  );
};
