import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { useTranslations } from "use-intl";

import { openMember } from "@/client/dock-store";
import { NewMessage } from "@/ui/inbox/new-message";

/** Finds a member and opens a composer for them; nothing is created before the first message. */
export const NewMessageDialog = ({
  isOpen,
  onOpenChange,
  viewerId,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.pages.new");

  return (
    <Dialog onOpenChange={onOpenChange} open={isOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>
        <div className="h-88 max-h-[50dvh] overflow-hidden rounded-lg border">
          <NewMessage
            onPick={person => {
              onOpenChange(false);
              openMember(person.id, { person });
            }}
            viewerId={viewerId}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
};
