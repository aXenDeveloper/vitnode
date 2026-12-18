import { cn } from "cn";
import { useTranslations } from "use-intl";

const showModal = (dialog: HTMLDialogElement | null) => {
  if (!dialog) return;
  dialog.showModal();
  return () => dialog.close();
};

/**
 * Blocks interaction with the page from the first paint while a dialog loads.
 * The browser handles focus containment and restores focus on close. A gate
 * without onDismiss must stay modal even when Escape is pressed.
 */
export const PendingDialog = ({
  children,
  className,
  label,
  onDismiss,
}: {
  children: React.ReactNode;
  className: string;
  label?: string;
  onDismiss?: () => void;
}) => {
  const t = useTranslations("core.global");

  return (
    <dialog
      aria-busy
      aria-label={label ?? t("loading")}
      className={cn(
        "fixed m-auto border-0 p-0 outline-none backdrop:bg-black/30 dark:backdrop:bg-black/60",
        className,
      )}
      closedby={onDismiss ? "closerequest" : "none"}
      onCancel={event => {
        event.preventDefault();
        onDismiss?.();
      }}
      onKeyDown={event => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) {
          if (!onDismiss) event.stopPropagation();
          return;
        }
        event.stopPropagation();
        event.preventDefault();
        onDismiss?.();
      }}
      onPointerDown={event => {
        if (!onDismiss || event.target !== event.currentTarget) return;
        const { top, bottom, left, right } =
          event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < left ||
          event.clientX > right ||
          event.clientY < top ||
          event.clientY > bottom
        ) {
          onDismiss();
        }
      }}
      ref={showModal}
    >
      {children}
    </dialog>
  );
};
