import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "./button";
import { DialogStackContext, useDialogStack } from "./dialog-stack";
import {
  dialogFooterFrameClassName,
  dialogFrameClassName,
  dialogPopupMotionClassName,
  dialogScrimClassName,
  dialogStackClassName,
  framedPopupClassName,
  modalActionsClassName,
} from "./modal-scrim";
import { PopupExit } from "./popup-exit";

/** Shared dialog options with VitNode's boolean open handler. */
export type DialogProps = Omit<
  DialogPrimitive.Root.Props,
  "children" | "onOpenChange"
> & {
  children?: React.ReactNode;
  onOpenChange?: (open: boolean) => void;
};

/** Escape puts a row picked up with the keyboard back; the dialog stays. */
const isSorting = ({ event }: { event: Event }) =>
  event.target instanceof Element &&
  event.target.matches(
    '[aria-roledescription="sortable"][aria-pressed="true"]',
  );

/**
 * Shell prompts have no persistent edits to protect. Keep
 * their focus, stacking and dismissal behavior without importing the unsaved
 * changes prompt into the site shell. Use Dialog for editable forms.
 */
export const DialogSurface = ({
  onDirtyClose,
  onOpenChange,
  ...props
}: DialogProps & { onDirtyClose?: () => void }) => (
  <DialogPrimitive.Root
    data-slot="dialog"
    onOpenChange={(open, details) => {
      if (!open && details.reason === "outside-press") {
        const target = details.event.target as Element | null;
        if (target?.closest("[data-sonner-toaster]")) {
          details.cancel();

          return;
        }
      }

      if (!open && details.reason === "escape-key" && isSorting(details)) {
        details.cancel();
        // The list still has to hear it, to put the row back.
        details.allowPropagation();

        return;
      }

      if (!open && onDirtyClose) {
        details.cancel();
        onDirtyClose();

        return;
      }

      onOpenChange?.(open);
    }}
    {...props}
  />
);

/** The element that opens the dialog. */
function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

/** An element that closes the dialog. */
function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

/** Whether the dialog draws its own close button over the header's corner. */
const DialogCloseButtonContext = React.createContext(false);

/** A translated Cancel link for the footer of a framed dialog. */
function DialogCancel() {
  const t = useTranslations("core.global");

  return (
    <DialogClose render={<Button size="sm" type="button" variant="link" />}>
      {t("cancel")}
    </DialogClose>
  );
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      className={cn(dialogScrimClassName, className)}
      data-slot="dialog-overlay"
      // Base UI skips a nested dialog's backdrop, leaving the one below it lit.
      forceRender
      {...props}
    />
  );
}

/**
 * The dialog panel, rendered in a portal over a scrim. `showCloseButton`
 * adds a translated close button by default. With `framed`, provide a Card
 * and its own dismissal action instead. `overlayClassName` styles the scrim.
 */
function DialogContent({
  className,
  children,
  overlayClassName,
  framed = false,
  showCloseButton = !framed,
  style,
  ...props
}: DialogPrimitive.Popup.Props & {
  /** Let a child Card supply the panel and footer, without a second gutter. */
  framed?: boolean;
  overlayClassName?: string;
  showCloseButton?: boolean;
}) {
  const t = useTranslations("core.global");
  const {
    initialFocus,
    observePopup,
    reportNested,
    style: stackStyle,
  } = useDialogStack();

  return (
    <DialogPortal>
      <PopupExit />
      <DialogOverlay className={overlayClassName} />
      <DialogPrimitive.Popup
        className={cn(
          dialogStackClassName,
          "fixed top-1/2 left-1/2 z-50 grid -translate-x-1/2 -translate-y-1/2 grid-cols-[minmax(0,1fr)]",
          dialogPopupMotionClassName,
          framed
            ? framedPopupClassName
            : cn(
                dialogFrameClassName,
                "max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] gap-3 overflow-y-auto overscroll-contain p-5 sm:max-h-[calc(100dvh-min(6rem,12dvh))] sm:max-w-lg",
              ),
          className,
        )}
        data-slot="dialog-content"
        initialFocus={initialFocus}
        ref={observePopup}
        style={state => ({
          ...stackStyle,
          ...(typeof style === "function" ? style(state) : style),
        })}
        {...props}
      >
        <DialogCloseButtonContext value={showCloseButton}>
          <DialogStackContext value={reportNested}>
            {children}
          </DialogStackContext>
        </DialogCloseButtonContext>
        {showCloseButton && (
          <DialogPrimitive.Close
            className="absolute end-3 top-3"
            data-slot="dialog-close"
            render={
              <Button
                aria-label={t("close")}
                className="pointer-coarse:size-10"
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            <XIcon aria-hidden />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

/** Holds the title and description, clear of the dialog's close button. */
function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  const hasCloseButton = React.use(DialogCloseButtonContext);

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-0.5",
        hasCloseButton && "pe-10",
        className,
      )}
      data-slot="dialog-header"
      {...props}
    />
  );
}

/**
 * Holds the dialog's actions. `showCloseButton` (default `false`) adds an
 * outline "Close" button.
 */
function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
}) {
  const t = useTranslations("core.global");

  return (
    <div
      className={cn(
        dialogFooterFrameClassName,
        modalActionsClassName,
        className,
      )}
      data-slot="dialog-footer"
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close
          data-slot="dialog-close"
          render={<Button variant="outline">{t("close")}</Button>}
        />
      )}
    </div>
  );
}

/** The dialog's accessible title. */
function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      className={cn(
        "font-heading text-base leading-snug font-semibold text-balance wrap-anywhere",
        className,
      )}
      data-slot="dialog-title"
      {...props}
    />
  );
}

/** The dialog's accessible description. */
function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm leading-relaxed text-pretty wrap-anywhere *:[a]:underline *:[a]:underline-offset-4",
        className,
      )}
      data-slot="dialog-description"
      {...props}
    />
  );
}

export {
  DialogCancel,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
