import { SignOutIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "../confirm-action/confirm-action-alert-dialog";
import { type DialogProps, DialogSurface } from "./dialog-surface";

const DialogContext = React.createContext<{
  isDirty?: boolean;
  open: boolean;
  setIsDirty?: (value: boolean) => void;
  setOpen?: (value: boolean) => void;
  setOpenAlertDialogBeforeClose?: (value: boolean) => void;
}>({
  open: false,
  setOpen: () => {},
  isDirty: false,
  setOpenAlertDialogBeforeClose: () => {},
});

/**
 * The surrounding {@link Dialog}'s state: `open`, `setOpen`, and the unsaved-
 * changes flag (`isDirty`, `setIsDirty`) that forms inside it set.
 */
const useDialog = () => React.use(DialogContext);

const alwaysRestoreFocus = () => true;

/**
 * A Base UI modal dialog, controlled (`open`) or uncontrolled. While a form
 * inside it reports unsaved changes, closing asks for confirmation first;
 * clicks on a toast do not count as clicking outside.
 */
function Dialog({ onOpenChange, open: openProp, ...props }: DialogProps) {
  const t = useTranslations("core.global");
  const [open, setOpen] = React.useState(false);
  const [isDirty, setIsDirty] = React.useState(false);
  // Mount on first use and keep the alert through its exit and focus return.
  const [openAlertDialogBeforeClose, setOpenAlertDialogBeforeClose] =
    React.useState<boolean | null>(null);

  const isOpen = openProp ?? open;

  const changeOpen = React.useCallback(
    (newOpen: boolean) => {
      onOpenChange?.(newOpen);
      setOpen(newOpen);
    },
    [onOpenChange],
  );

  const contextValue = React.useMemo(
    () => ({
      open: isOpen,
      setOpen: changeOpen,
      isDirty,
      setIsDirty,
      setOpenAlertDialogBeforeClose,
    }),
    [isOpen, changeOpen, isDirty],
  );

  return (
    <DialogContext value={contextValue}>
      <DialogSurface
        {...props}
        onDirtyClose={
          isDirty ? () => setOpenAlertDialogBeforeClose(true) : undefined
        }
        onOpenChange={changeOpen}
        open={isOpen}
      />

      {openAlertDialogBeforeClose !== null && (
        <ConfirmActionAlertDialog
          description={t("are_you_sure_want_to_leave_form.desc")}
          finalFocus={alwaysRestoreFocus}
          icon={<SignOutIcon aria-hidden weight="duotone" />}
          onOpenChange={setOpenAlertDialogBeforeClose}
          onSubmit={({ onClose }) => {
            setIsDirty(false);
            onClose();
            changeOpen(false);
          }}
          open={openAlertDialogBeforeClose}
          textSubmit={t("are_you_sure_want_to_leave_form.confirm")}
          title={t("are_you_sure_want_to_leave_form.title")}
        />
      )}
    </DialogContext>
  );
}

export { Dialog, useDialog };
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
} from "./dialog-surface";
