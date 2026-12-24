import type { UserPresence } from "@vitnode/api/lib/user-presence";

import {
  ArrowClockwiseIcon,
  EyeIcon,
  EyeSlashIcon,
  PulseIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { DateFormat } from "@/components/date-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UserPresenceStatus } from "@/components/user-presence-status";
import { lineIcon } from "@/lib/line-icon";
import { DetailFrame } from "@/views/admin/views/core/shared/detail-frame";

import { adminUserPresenceQueryOptions } from "./user-presence-query";
import { DetailRow } from "./user-profile-cards";

const PulseLineIcon = lineIcon(PulseIcon);

export const UserPresenceCardContent = ({
  presence,
}: {
  presence: UserPresence;
}) => {
  const t = useTranslations("admin.user.show.presence");

  if (presence.status === "hidden") {
    return (
      <dl className="divide-border -my-2.5 flex flex-col divide-y">
        <DetailRow label={t("status")}>
          <UserPresenceStatus presence={presence} />
        </DetailRow>
        <DetailRow label={t("visibility")}>
          <span className="text-muted-foreground text-pretty whitespace-normal">
            {t("unknown")}
          </span>
        </DetailRow>
      </dl>
    );
  }

  return (
    <dl className="divide-border -my-2.5 flex flex-col divide-y">
      <DetailRow label={t("status")}>
        <UserPresenceStatus presence={presence} />
      </DetailRow>
      <DetailRow label={t("lastActivity")}>
        {presence.lastSeenAt ? (
          <DateFormat date={presence.lastSeenAt} />
        ) : (
          <span className="text-muted-foreground">{t("never")}</span>
        )}
      </DetailRow>
      <DetailRow label={t("visibility")}>
        {presence.isHidden ? (
          <Badge variant="warning">
            <EyeSlashIcon aria-hidden weight="duotone" />
            {t("hiddenFromPublic")}
          </Badge>
        ) : (
          <Badge variant="secondary">
            <EyeIcon aria-hidden weight="duotone" />
            {t("visible")}
          </Badge>
        )}
      </DetailRow>
    </dl>
  );
};

export const UserPresenceCard = ({
  adminUserId,
  userId,
}: {
  adminUserId: AdminIdentity;
  userId: number;
}) => {
  const t = useTranslations("admin.user.show.presence");
  const tError = useTranslations("core.global.errors");
  const { data, isError, isFetching, refetch } = useQuery(
    adminUserPresenceQueryOptions({ adminUserId, userId }),
  );

  return (
    <DetailFrame icon={PulseLineIcon} title={t("title")}>
      {data ? (
        <UserPresenceCardContent presence={data} />
      ) : isError ? (
        <div className="flex flex-col items-start gap-3" role="alert">
          <p className="text-muted-foreground text-sm">
            {tError("internal_server_error")}
          </p>
          <Button
            isLoading={isFetching}
            onClick={() => {
              void refetch();
            }}
            size="sm"
            variant="outline"
          >
            <ArrowClockwiseIcon aria-hidden />
            {tError("try_again")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
        </div>
      )}
    </DetailFrame>
  );
};
