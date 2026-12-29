import type { UserBlockLevel } from "@vitnode/api/lib/user-blocks/const";

import {
  CaretDownIcon,
  UserCheckIcon,
  UserMinusIcon,
} from "@phosphor-icons/react/ssr";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { USER_BLOCK_LEVELS } from "@vitnode/api/lib/user-blocks/const";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Avatar } from "@/components/avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { userProfileHref } from "@/components/user-profile-href";
import { sharedItemPart } from "@/tanstack/view-transitions/shared";
import { LoadErrorEmpty } from "@/views/error/load-error";

import {
  SETTINGS_ROW,
  SettingsGroup,
  SettingsRow,
} from "../auth/settings/settings-group";
import {
  invalidateUserBlocks,
  isUserBlockLevel,
  removeUserBlock,
  saveUserBlock,
  userBlocksListQueryOptions,
} from "./blocks-query";

const SKELETON_ROWS = ["s-block-0", "s-block-1", "s-block-2"];

interface BlockedMember {
  level: UserBlockLevel;
  user: {
    avatarColor: string;
    avatarUrl: null | string;
    id: number;
    name: string;
    nameCode: string;
  };
}

const BlockedMemberRow = ({ entry }: { entry: BlockedMember }) => {
  const t = useTranslations("core.auth.settings.blocks");
  const tErrors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const [busy, setBusy] = React.useState<"level" | "remove" | null>(null);
  const { level, user } = entry;
  const selectId = React.useId();

  const changeLevel = async (next: UserBlockLevel) => {
    setBusy("level");
    try {
      const result = await saveUserBlock({ level: next, userId: user.id });
      if (!result.ok) {
        const isServerError = result.failure === "server_error";
        toast.error(isServerError ? tErrors("title") : t("save_error"), {
          description:
            result.failure === "server_error"
              ? tErrors("internal_server_error")
              : t(`errors.${result.failure}`),
        });

        return;
      }

      await invalidateUserBlocks(queryClient);
      toast.success(t("level_saved"), {
        description: t(`level_saved_desc.${next}`, { name: user.name }),
      });
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("remove");
    try {
      if (!(await removeUserBlock(user.id))) {
        toast.error(tErrors("title"), {
          description: tErrors("internal_server_error"),
        });

        return;
      }

      await invalidateUserBlocks(queryClient);
      toast.success(t("removed"), {
        description: t("removed_desc", { name: user.name }),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsRow
      description={`@${user.nameCode}`}
      label={
        <Link
          className="underline-offset-4 hover:underline"
          to={userProfileHref(user.nameCode)}
          {...sharedItemPart(userProfileHref(user.nameCode), "title")}
        >
          {user.name}
        </Link>
      }
      media={
        <Avatar alt="" className="size-9 rounded-full" size={36} user={user} />
      }
      stacked
    >
      <label className="sr-only" htmlFor={selectId}>
        {t("level_label", { name: user.name })}
      </label>
      <NativeSelect
        disabled={busy !== null}
        id={selectId}
        onChange={event => {
          const next = event.target.value;
          if (isUserBlockLevel(next)) void changeLevel(next);
        }}
        size="sm"
        value={level}
      >
        {USER_BLOCK_LEVELS.map(option => (
          <NativeSelectOption key={option} value={option}>
            {t(`level.${option}`)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        aria-description={`${user.name} (@${user.nameCode})`}
        disabled={busy === "level"}
        isLoading={busy === "remove"}
        onClick={() => void remove()}
        size="sm"
        variant="outline"
      >
        <UserCheckIcon aria-hidden="true" weight="duotone" />
        {t("remove")}
      </Button>
    </SettingsRow>
  );
};

/**
 * Settings → Privacy → Ignored and blocked members: the signed-in member's
 * list, each with its level and **Remove**. Keyed by viewer.
 */
export const BlockedMembersSettings = ({ viewerId }: { viewerId: number }) => {
  const t = useTranslations("core.auth.settings.blocks");
  const tErrors = useTranslations("core.global.errors");
  const query = useInfiniteQuery(userBlocksListQueryOptions({ viewerId }));
  const entries = query.data?.pages.flatMap(page => page.edges) ?? [];

  if (query.isError && !query.data) {
    return (
      <LoadErrorEmpty
        className="border"
        description={t("load_error.desc")}
        icon={<UserMinusIcon aria-hidden="true" weight="duotone" />}
        retry={{
          isLoading: query.isFetching,
          label: tErrors("try_again"),
          onClick: () => void query.refetch(),
        }}
        title={t("load_error.title")}
      />
    );
  }

  return (
    <SettingsGroup
      description={t("desc")}
      footer={
        query.hasNextPage ? (
          <Button
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            size="sm"
            variant="outline"
          >
            <CaretDownIcon aria-hidden="true" />
            {t("load_more")}
          </Button>
        ) : undefined
      }
      section="blocks"
      title={t("title")}
    >
      {query.isError ? (
        <li className="py-4">
          <Alert variant="warning">
            <AlertDescription>{t("refetch_error")}</AlertDescription>
          </Alert>
        </li>
      ) : null}
      {query.isPending ? (
        SKELETON_ROWS.map(id => (
          <li
            aria-hidden
            className={cn(SETTINGS_ROW, "flex-wrap")}
            key={id}
          >
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Skeleton className="h-5 w-32 max-w-full" />
              <Skeleton className="h-5 w-24 max-w-full" />
            </div>
            <div className="flex w-full flex-wrap gap-2 @lg:w-auto">
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-24" />
            </div>
          </li>
        ))
      ) : entries.length === 0 ? (
        <li
          className={cn(
            SETTINGS_ROW,
            "text-muted-foreground text-sm leading-relaxed",
          )}
        >
          {t("empty")}
        </li>
      ) : (
        entries.map(entry => (
          <BlockedMemberRow entry={entry} key={entry.user.id} />
        ))
      )}
    </SettingsGroup>
  );
};
