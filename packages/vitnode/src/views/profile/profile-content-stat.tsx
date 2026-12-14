import { useTranslations } from "use-intl";

import { ProfileStat } from "./profile-content";
import {
  ProfileContentCount,
  useProfileContentCount,
} from "./profile-content-count";

/**
 * The content count as a {@link ProfileStat} cell for the profile card's
 * stats row; its label opens the browse view.
 */
export const ProfileContentStat = ({
  onOpen,
  userId,
}: {
  /** Opens **Show all content**. */
  onOpen: () => void;
  userId: number;
}) => {
  const t = useTranslations("core.profile.stats");
  const { count, facets } = useProfileContentCount(userId);

  return (
    <ProfileStat
      label={
        <button
          aria-label={
            facets.isSuccess ? t("content_label", { count }) : undefined
          }
          className="hover:text-foreground focus-visible:ring-ring/50 rounded-sm underline-offset-4 outline-none after:absolute after:inset-0 hover:underline focus-visible:ring-3"
          onClick={onOpen}
          type="button"
        >
          {t("content")}
        </button>
      }
    >
      <ProfileContentCount userId={userId} />
    </ProfileStat>
  );
};
