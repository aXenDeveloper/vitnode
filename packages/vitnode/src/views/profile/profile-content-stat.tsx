import { FilesIcon } from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { Skeleton } from "@/components/ui/skeleton";

import type { UserProfile } from "./profile-query";

import { useProfileContentCount } from "./profile-content-count";
import { ProfileFollowStats } from "./profile-follows";
import { ProfileStat } from "./profile-stats";

/** Activity counts shared by the profile and its read-only preview. */
export const ProfileActivityStats = ({
  onOpen,
  canOpenFollows = false,
  user,
  viewerId,
}: {
  /** Opens the member's content browser on the full profile. */
  onOpen?: () => void;
  /** Only the full profile opens lists, subject to the member's visibility settings. */
  canOpenFollows?: boolean;
  user: UserProfile;
  viewerId: null | number;
}) => {
  const t = useTranslations("core.profile.stats");
  const { count, facets } = useProfileContentCount(user.id);

  return (
    <>
      <ProfileStat
        actionLabel={
          facets.isSuccess ? t("content_label", { count }) : undefined
        }
        icon={FilesIcon}
        label={t("content")}
        onClick={onOpen}
      >
        {facets.isPending ? (
          <Skeleton className="h-4 w-8" />
        ) : facets.isError ? (
          <span className="text-muted-foreground">–</span>
        ) : (
          count
        )}
      </ProfileStat>
      {typeof user.followersCount === "number" ? (
        <ProfileFollowStats
          canOpen={canOpenFollows}
          followersCount={user.followersCount}
          followingCount={user.followingCount ?? 0}
          userId={user.id}
          viewerId={viewerId}
        />
      ) : null}
    </>
  );
};
