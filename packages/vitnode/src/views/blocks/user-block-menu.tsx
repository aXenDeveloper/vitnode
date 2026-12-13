import type { UserBlockLevel } from "@vitnode/api/lib/user-blocks/const";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BanIcon, EyeIcon, EyeOffIcon, UserRoundCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { ContentConfirmAction } from "@/components/confirm-action/content";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

import type { UserBlockFailure } from "./blocks-query";

import {
  invalidateUserBlocks,
  removeUserBlock,
  saveUserBlock,
  userBlockIdsQueryOptions,
  userBlockLevelOf,
} from "./blocks-query";

/** The member the menu acts on. */
export interface UserBlockMenuUser {
  id: number;
  name: string;
}

/** Asks before blocking `user`; `onBlock` resolves `true` once it worked. */
export const BlockDialog = ({
  onBlock,
  onOpenChange,
  open,
  user,
}: {
  onBlock: () => Promise<boolean>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  user: UserBlockMenuUser;
}) => {
  const t = useTranslations("core.profile.blocks");

  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive/10 text-destructive">
            <BanIcon aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle className="text-balance">
            {t("dialog.title", { name: user.name })}
          </AlertDialogTitle>
          <AlertDialogDescription className="leading-relaxed text-pretty">
            {t("dialog.desc", { name: user.name })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <ContentConfirmAction
          onSubmit={async ({ onClose }) => {
            if (await onBlock()) onClose();
          }}
          textSubmit={
            <>
              <BanIcon aria-hidden="true" />
              {t("action.block")}
            </>
          }
        />
      </AlertDialogContent>
    </AlertDialog>
  );
};

/** What {@link useUserBlockActions} returns. */
export interface UserBlockActions {
  /** Blocks the member; `true` once it worked. Toasts either way. */
  block: () => Promise<boolean>;
  /** `null` when the viewer neither ignores nor blocks the member. */
  current: null | UserBlockLevel;
  /** Ignores the member at once; the toast offers Undo. */
  ignore: () => Promise<void>;
  /** The viewer's lists are still loading. */
  isPending: boolean;
  /** Stops ignoring or blocking the member. */
  unset: () => Promise<void>;
}

/**
 * Ignore, block and undo for one member, with their toasts. Staff can't be
 * ignored or blocked; the API refuses and a toast says why.
 */
export const useUserBlockActions = ({
  user,
  viewerId,
}: {
  user: UserBlockMenuUser;
  viewerId: number;
}): UserBlockActions => {
  const t = useTranslations("core.profile.blocks");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery(userBlockIdsQueryOptions({ viewerId }));
  const current = userBlockLevelOf(data, user.id);

  const showFailure = (failure: UserBlockFailure) => {
    toast.error(tErrors("title"), {
      description:
        failure === "server_error"
          ? tErrors("internal_server_error")
          : t(`errors.${failure}`),
    });
  };

  const save = async (level: UserBlockLevel): Promise<boolean> => {
    const result = await saveUserBlock({ level, userId: user.id });
    if (!result.ok) {
      showFailure(result.failure);

      return false;
    }

    await invalidateUserBlocks(queryClient);

    return true;
  };

  const remove = async (): Promise<boolean> => {
    if (!(await removeUserBlock(user.id))) {
      showFailure("server_error");

      return false;
    }

    await invalidateUserBlocks(queryClient);

    return true;
  };

  return {
    block: async () => {
      if (!(await save("block"))) return false;

      toast.success(t("success.block", { name: user.name }), {
        description: t("success.block_desc"),
      });

      return true;
    },
    current,
    ignore: async () => {
      const previous = current;
      if (!(await save("ignore"))) return;

      toast.success(t("success.ignore", { name: user.name }), {
        action: {
          label: t("undo"),
          onClick: () => {
            void (previous === "block" ? save("block") : remove());
          },
        },
        description: t("success.ignore_desc"),
      });
    },
    isPending,
    unset: async () => {
      if (!(await remove())) return;

      toast.success(t("removed", { name: user.name }), {
        description: t("removed_desc"),
      });
    },
  };
};

/**
 * Ignore (applied at once) and Block (asks first through `onBlock`), or Stop
 * ignoring / Unblock. Render inside a `DropdownMenuContent`; keep
 * {@link BlockDialog} outside it so it survives the menu closing.
 */
export const UserBlockMenuItems = ({
  actions: { current, ignore, isPending, unset },
  onBlock,
}: {
  actions: UserBlockActions;
  onBlock: () => void;
}) => {
  const t = useTranslations("core.profile.blocks");

  return (
    <>
      {current === "ignore" ? (
        <DropdownMenuItem onClick={() => void unset()}>
          <EyeIcon aria-hidden="true" />
          {t("stop_ignoring")}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem disabled={isPending} onClick={() => void ignore()}>
          <EyeOffIcon aria-hidden="true" />
          {t("action.ignore")}
        </DropdownMenuItem>
      )}
      {current === "block" ? (
        <DropdownMenuItem onClick={() => void unset()}>
          <UserRoundCheckIcon aria-hidden="true" />
          {t("unblock")}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem
          disabled={isPending}
          onClick={onBlock}
          variant="destructive"
        >
          <BanIcon aria-hidden="true" />
          {t("action.block")}
        </DropdownMenuItem>
      )}
    </>
  );
};
