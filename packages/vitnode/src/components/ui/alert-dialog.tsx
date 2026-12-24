import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { ConfirmationFrame } from "@/components/confirmation-frame";
import { Button } from "@/components/ui/button";
import {
  DialogStackContext,
  useDialogStack,
} from "@/components/ui/dialog-stack";
import {
  dialogPopupMotionClassName,
  dialogScrimClassName,
  dialogStackClassName,
  framedPopupClassName,
  modalActionsClassName,
} from "@/components/ui/modal-scrim";

const AlertDialogContext = React.createContext<{
  open: boolean;
  setOpen?: (value: boolean) => void;
}>({
  open: false,
  setOpen: () => {},
});

/**
 * The surrounding {@link AlertDialog}'s `open` state and its `setOpen`, for
 * closing the dialog from inside it, e.g. after an async confirm.
 */
const useAlertDialog = () => React.use(AlertDialogContext);

/**
 * A Base UI alert dialog for confirming a destructive or important action.
 * Works controlled (`open`) or uncontrolled, and shares its state through
 * {@link useAlertDialog}.
 */
function AlertDialog({
  onOpenChange,
  open: openProp,
  ...props
}: Omit<AlertDialogPrimitive.Root.Props, "onOpenChange"> & {
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const isOpen = openProp ?? open;

  const changeOpen = React.useCallback(
    (newOpen: boolean) => {
      onOpenChange?.(newOpen);
      setOpen(newOpen);
    },
    [onOpenChange],
  );

  const contextValue = React.useMemo(
    () => ({ open: isOpen, setOpen: changeOpen }),
    [changeOpen, isOpen],
  );

  return (
    <AlertDialogContext value={contextValue}>
      <AlertDialogPrimitive.Root
        data-slot="alert-dialog"
        onOpenChange={changeOpen}
        open={isOpen}
        {...props}
      />
    </AlertDialogContext>
  );
}

/** The element that opens the dialog. */
function AlertDialogTrigger({ ...props }: AlertDialogPrimitive.Trigger.Props) {
  return (
    <AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />
  );
}

function AlertDialogPortal({ ...props }: AlertDialogPrimitive.Portal.Props) {
  return (
    <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
  );
}

function AlertDialogOverlay({
  className,
  ...props
}: AlertDialogPrimitive.Backdrop.Props) {
  return (
    <AlertDialogPrimitive.Backdrop
      className={cn(dialogScrimClassName, className)}
      data-slot="alert-dialog-overlay"
      // Base UI skips a nested dialog's backdrop, leaving the one below it lit.
      forceRender
      {...props}
    />
  );
}

/**
 * A framed confirmation with a scrollable popup. The panel holds the header
 * and any fields. Pass secondary actions in `footer` to place them below it.
 * The default maximum width is `lg`, or `md` with `size="sm"`; a small one
 * opened from another dialog is `sm`, so it stays clear of that dialog's edges.
 */
function AlertDialogContent({
  children,
  className,
  footer,
  size = "default",
  style,
  ...props
}: AlertDialogPrimitive.Popup.Props & {
  /** Actions to render beneath the panel. */
  footer?: React.ReactNode;
  size?: "default" | "sm";
}) {
  const {
    initialFocus,
    observePopup,
    reportNested,
    style: stackStyle,
  } = useDialogStack();

  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Popup
        className={cn(
          dialogStackClassName,
          framedPopupClassName,
          size === "default" ? "sm:max-w-lg" : "sm:data-nested:max-w-sm",
          "fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2",
          dialogPopupMotionClassName,
          className,
        )}
        data-size={size}
        data-slot="alert-dialog-content"
        initialFocus={initialFocus}
        ref={observePopup}
        style={state => ({
          ...stackStyle,
          ...(typeof style === "function" ? style(state) : style),
        })}
        {...props}
      >
        <DialogStackContext value={reportNested}>
          <ConfirmationFrame footer={footer}>{children}</ConfirmationFrame>
        </DialogStackContext>
      </AlertDialogPrimitive.Popup>
    </AlertDialogPortal>
  );
}

/** Holds the title, description and optional media. */
function AlertDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col items-center gap-1 text-center wrap-anywhere",
        className,
      )}
      data-slot="alert-dialog-header"
      {...props}
    />
  );
}

/** Holds the cancel and action buttons. */
function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        modalActionsClassName,
        "sm:justify-center [&>button]:h-auto [&>button]:min-h-9 [&>button]:max-w-full [&>button]:py-2 [&>button]:whitespace-normal",
        className,
      )}
      data-slot="alert-dialog-footer"
      {...props}
    />
  );
}

/** An icon or image shown in the header. */
function AlertDialogMedia({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "bg-muted text-foreground mb-2 inline-flex size-10 items-center justify-center rounded-lg *:[svg]:size-6",
        className,
      )}
      data-slot="alert-dialog-media"
      {...props}
    />
  );
}

/** The dialog's accessible title. */
function AlertDialogTitle({
  className,
  ...props
}: AlertDialogPrimitive.Title.Props) {
  return (
    <AlertDialogPrimitive.Title
      className={cn(
        "font-heading text-lg leading-snug font-semibold text-balance wrap-anywhere",
        className,
      )}
      data-slot="alert-dialog-title"
      {...props}
    />
  );
}

/** The dialog's accessible description. */
function AlertDialogDescription({
  className,
  ...props
}: AlertDialogPrimitive.Description.Props) {
  return (
    <AlertDialogPrimitive.Description
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm leading-relaxed text-pretty *:[a]:underline *:[a]:underline-offset-4",
        className,
      )}
      data-slot="alert-dialog-description"
      {...props}
    />
  );
}

type AlertDialogButtonSize = "default" | "lg" | "sm" | "xs";

/**
 * A {@link Button} that closes the dialog. `variant` and `size` default to
 * `"default"`; the label defaults to the translated "Confirm".
 */
function AlertDialogAction({
  children,
  className,
  variant = "default",
  size = "default",
  ...props
}: AlertDialogPrimitive.Close.Props &
  Pick<React.ComponentProps<typeof Button>, "variant"> & {
    size?: AlertDialogButtonSize;
  }) {
  const t = useTranslations("core.global");

  return (
    <AlertDialogPrimitive.Close
      className={cn(className)}
      data-slot="alert-dialog-action"
      render={<Button size={size} variant={variant} />}
      {...props}
    >
      {children ?? t("confirm")}
    </AlertDialogPrimitive.Close>
  );
}

/**
 * A {@link Button} that closes the dialog without acting. `variant` defaults to
 * `"outline"`, `size` to `"default"`; the label defaults to the translated
 * "Cancel".
 */
function AlertDialogCancel({
  children,
  className,
  variant = "outline",
  size = "default",
  ...props
}: AlertDialogPrimitive.Close.Props &
  Pick<React.ComponentProps<typeof Button>, "variant"> & {
    size?: AlertDialogButtonSize;
  }) {
  const t = useTranslations("core.global");

  return (
    <AlertDialogPrimitive.Close
      className={cn(className)}
      data-slot="alert-dialog-cancel"
      render={<Button size={size} variant={variant} />}
      {...props}
    >
      {children ?? t("cancel")}
    </AlertDialogPrimitive.Close>
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogTitle,
  AlertDialogTrigger,
  useAlertDialog,
};
