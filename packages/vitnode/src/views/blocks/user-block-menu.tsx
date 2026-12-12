import type { UserBlockLevel } from "@vitnode/api/lib/user-blocks/const";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { USER_BLOCK_LEVELS } from "@vitnode/api/lib/user-blocks/const";
import {
  BanIcon,
  EyeIcon,
  EyeOffIcon,
  MoreHorizontalIcon,
  UserRoundCheckIcon,
} from "lucide-react";
import React from "react";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import {
  invalidateUserBlocks,
  isUserBlockLevel,
  removeUserBlock,
  saveUserBlock,
  userBlockIdsQueryOptions,
} from "./blocks-query";

const LEVEL_ICON = { block: BanIcon, ignore: EyeOffIcon } as const;

/** The member the menu acts on. */
export interface UserBlockMenuUser {
  id: number;
  name: string;
}

const BlockDialog = ({
  level,
  onLevelChange,
  onOpenChange,
  open,
  user,
}: {
  level: UserBlockLevel;
  onLevelChange: (level: UserBlockLevel) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  user: UserBlockMenuUser;
}) => {
  const t = useTranslations("core.profile.blocks");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const Icon = LEVEL_ICON[level];

  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-muted text-foreground">
            <Icon aria-hidden="true" />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {t("dialog.title", { name: user.name })}
          </AlertDialogTitle>
          <AlertDialogDescription className="leading-relaxed text-pretty">
            {t("dialog.desc")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <RadioGroup
          aria-label={t("dialog.level_label")}
          onValueChange={next => {
            if (isUserBlockLevel(next)) onLevelChange(next);
          }}
          value={level}
        >
          {USER_BLOCK_LEVELS.map(option => (
            <Label
              className="flex items-start gap-3 rounded-lg border p-3"
              key={option}
            >
              <RadioGroupItem className="mt-0.5" value={option} />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-sm font-medium">
                  {t(`level.${option}.title`)}
                </span>
                <span className="text-muted-foreground text-sm leading-relaxed font-normal text-pretty">
                  {t(`level.${option}.desc`)}
                </span>
              </span>
            </Label>
          ))}
        </RadioGroup>

        <ContentConfirmAction
          onSubmit={async ({ onClose }) => {
            const result = await saveUserBlock({ level, userId: user.id });
            if (!result.ok) {
              toast.error(tErrors("title"), {
                description:
                  result.failure === "server_error"
                    ? tErrors("internal_server_error")
                    : t(`errors.${result.failure}`),
              });

              return;
            }

            await invalidateUserBlocks(queryClient);
            onClose();
            toast.success(t(`success.${level}`, { name: user.name }), {
              description: t(`success.${level}_desc`),
            });
          }}
          submitVariant={level === "block" ? "destructive" : "default"}
          textSubmit={
            <>
              <Icon aria-hidden="true" />
              {t(`action.${level}`)}
            </>
          }
        />
      </AlertDialogContent>
    </AlertDialog>
  );
};

/**
 * The "…" menu beside a member's name for another signed-in member: Ignore
 * and Block (a dialog explains the difference), or Stop ignoring / Unblock.
 * Staff can't be ignored or blocked; the API refuses and a toast says why.
 * Needs the `core.profile` messages. Render it only for a signed-in viewer
 * who isn't `user`.
 */
export const UserBlockMenu = ({
  className,
  user,
  viewerId,
}: {
  className?: string;
  user: UserBlockMenuUser;
  viewerId: number;
}) => {
  const t = useTranslations("core.profile.blocks");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery(userBlockIdsQueryOptions({ viewerId }));
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [level, setLevel] = React.useState<UserBlockLevel>("ignore");
  const current: null | UserBlockLevel = data?.blocked.has(user.id)
    ? "block"
    : data?.ignored.has(user.id)
      ? "ignore"
      : null;

  const openDialog = (next: UserBlockLevel) => {
    setLevel(next);
    setDialogOpen(true);
  };

  const remove = async () => {
    const ok = await removeUserBlock(user.id);
    if (!ok) {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    await invalidateUserBlocks(queryClient);
    toast.success(t("removed", { name: user.name }), {
      description: t("removed_desc"),
    });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("menu", { name: user.name })}
              className={className}
              size="icon"
              variant="outline"
            />
          }
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {current === "ignore" ? (
            <DropdownMenuItem onClick={() => void remove()}>
              <EyeIcon aria-hidden="true" />
              {t("stop_ignoring")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={isPending}
              onClick={() => {
                openDialog("ignore");
              }}
            >
              <EyeOffIcon aria-hidden="true" />
              {t("action.ignore")}
            </DropdownMenuItem>
          )}
          {current === "block" ? (
            <DropdownMenuItem onClick={() => void remove()}>
              <UserRoundCheckIcon aria-hidden="true" />
              {t("unblock")}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={isPending}
              onClick={() => {
                openDialog("block");
              }}
              variant="destructive"
            >
              <BanIcon aria-hidden="true" />
              {t("action.block")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <BlockDialog
        level={level}
        onLevelChange={setLevel}
        onOpenChange={setDialogOpen}
        open={dialogOpen}
        user={user}
      />
    </>
  );
};
