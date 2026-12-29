import { DialogCancel } from "@/components/ui/dialog";
import { AuthCard } from "@/views/auth/auth-card";
import { AuthDialogHeader } from "@/views/auth/auth-dialog-header";

/** Single-action moderation dialogs share the account confirmation layout. */
export const ModerationDialogCard = ({
  children,
  ...heading
}: React.ComponentProps<typeof AuthDialogHeader> & {
  children?: React.ReactNode;
}) => (
  <AuthCard
    footer={<DialogCancel />}
    form={
      <>
        <AuthDialogHeader {...heading} />
        {children}
      </>
    }
  />
);
