import type { ContentPermissions } from "@vitnode/core/tanstack/content";

import {
  BookmarkSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  FlagIcon,
  FolderOpenIcon,
  LockIcon,
  LockOpenIcon,
  PushPinIcon,
  PushPinSlashIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@vitnode/core/components/ui/dropdown-menu";
import { useTranslations } from "use-intl";

type TopicMenuAccess = Pick<
  ContentPermissions,
  "canClose" | "canDelete" | "canHide" | "canMove" | "canReport"
> & { canPin: boolean; canSetPrefix: boolean };

const canManageTopic = (can: TopicMenuAccess) =>
  can.canPin || can.canClose || can.canMove || can.canSetPrefix;

/** Whether the menu has any item for the viewer. */
export const hasTopicMenuItems = (can: TopicMenuAccess) =>
  canManageTopic(can) || can.canReport || can.canHide || can.canDelete;

interface TopicMenuItemsProps {
  /** What the viewer may do; an action they may not is left out. */
  can: TopicMenuAccess;
  /** What the topic is now, for the actions that switch it. */
  is: { closed: boolean; hidden: boolean; pinned: boolean };
  on: {
    close: () => void;
    delete: () => void;
    hide: () => void;
    move: () => void;
    pin: () => void;
    prefix: () => void;
    report: () => void;
  };
}

/** Pin or Unpin, Close or Reopen, Move and Change prefix. */
const ManageItems = ({
  can: { canClose, canMove, canPin, canSetPrefix },
  is: { closed, pinned },
  on,
}: TopicMenuItemsProps) => {
  const t = useTranslations("@vitnode/forum.topics.detail");

  return (
    <>
      {canPin ? (
        <DropdownMenuItem onClick={on.pin}>
          {pinned ? (
            <PushPinSlashIcon aria-hidden="true" weight="duotone" />
          ) : (
            <PushPinIcon aria-hidden="true" weight="duotone" />
          )}
          {pinned ? t("pin.unpin") : t("pin.pin")}
        </DropdownMenuItem>
      ) : null}
      {canClose ? (
        <DropdownMenuItem onClick={on.close}>
          {closed ? (
            <LockOpenIcon aria-hidden="true" weight="duotone" />
          ) : (
            <LockIcon aria-hidden="true" weight="duotone" />
          )}
          {closed ? t("reopen") : t("close")}
        </DropdownMenuItem>
      ) : null}
      {canMove ? (
        <DropdownMenuItem onClick={on.move}>
          <FolderOpenIcon aria-hidden="true" weight="duotone" />
          {t("move")}
        </DropdownMenuItem>
      ) : null}
      {canSetPrefix ? (
        <DropdownMenuItem onClick={on.prefix}>
          <BookmarkSimpleIcon aria-hidden="true" weight="duotone" />
          {t("change_prefix")}
        </DropdownMenuItem>
      ) : null}
    </>
  );
};

/** Hide or Unhide, and Delete. */
const RemoveItems = ({
  can: { canDelete, canHide },
  is: { hidden },
  on,
}: TopicMenuItemsProps) => {
  const t = useTranslations("@vitnode/forum.topics.detail");

  return (
    <>
      {canHide ? (
        <DropdownMenuItem onClick={on.hide}>
          {hidden ? (
            <EyeIcon aria-hidden="true" weight="duotone" />
          ) : (
            <EyeSlashIcon aria-hidden="true" weight="duotone" />
          )}
          {hidden ? t("unhide") : t("hide")}
        </DropdownMenuItem>
      ) : null}
      {canDelete ? (
        <DropdownMenuItem onClick={on.delete} variant="destructive">
          <TrashIcon aria-hidden="true" weight="duotone" />
          {t("delete.action")}
        </DropdownMenuItem>
      ) : null}
    </>
  );
};

/** The items of the topic's **More actions** menu, in groups. */
export const TopicMenuItems = (props: TopicMenuItemsProps) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const { can, on } = props;
  const canManage = canManageTopic(can);

  return (
    <>
      <ManageItems {...props} />
      {can.canReport ? (
        <>
          {canManage ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem onClick={on.report}>
            <FlagIcon aria-hidden="true" weight="duotone" />
            {t("report")}
          </DropdownMenuItem>
        </>
      ) : null}
      {(can.canHide || can.canDelete) && (canManage || can.canReport) ? (
        <DropdownMenuSeparator />
      ) : null}
      <RemoveItems {...props} />
    </>
  );
};
