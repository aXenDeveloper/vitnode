import type { ProfileFieldDisplay } from "@vitnode/api/lib/profile-fields/projection";

import { LockSimpleIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "use-intl";

import { TooltipWithContent } from "@/components/ui/tooltip";
import { ProfileFieldGroups } from "@/views/profile-fields/profile-field-groups";

import { ProfileFieldValue } from "./profile-field-value";
import {
  publicProfileFieldsQueryOptions,
  resolveProfileFieldText,
  viewerProfileFieldsQueryOptions,
} from "./profile-fields-query";

/**
 * The custom answers a viewer may see on a profile, in field order: the public
 * ones (shared and cacheable) merged with members-only and owner-only ones
 * (private, keyed by viewer). The second query waits for the session so a
 * guest's request never runs first.
 */
export const useProfileFieldAnswers = ({
  sessionPending,
  userId,
  viewerId,
}: {
  sessionPending: boolean;
  userId: number;
  viewerId: null | number;
}): ProfileFieldDisplay[] => {
  const { data: shared = [] } = useQuery(
    publicProfileFieldsQueryOptions(userId),
  );
  const { data: extra = [] } = useQuery({
    ...viewerProfileFieldsQueryOptions({ userId, viewerId: viewerId ?? 0 }),
    enabled: viewerId !== null && !sessionPending,
  });
  const byId = new Map(
    [...shared, ...(viewerId === null ? [] : extra)].map(field => [
      field.id,
      field,
    ]),
  );

  return [...byId.values()].sort(
    (a, b) => a.position - b.position || a.id - b.id,
  );
};

const AudienceHint = ({
  audience,
}: {
  audience: ProfileFieldDisplay["audience"];
}) => {
  const t = useTranslations("core.profile_fields.audience_hint");
  if (audience === "public") return null;
  const Icon = audience === "members" ? UsersThreeIcon : LockSimpleIcon;
  const label = t(audience);

  return (
    <TooltipWithContent text={label}>
      <span
        aria-label={label}
        className="text-muted-foreground inline-flex shrink-0"
        role="img"
      >
        <Icon aria-hidden className="size-3.5" weight="duotone" />
      </span>
    </TooltipWithContent>
  );
};

/**
 * Custom profile answers as a definition list, for the profile's About
 * section. Read-only: imports no form code.
 */
export const ProfileFieldsList = ({
  fields,
}: {
  fields: ProfileFieldDisplay[];
}) => {
  const locale = useLocale();

  return (
    <div className="flex min-w-0 flex-col gap-5" data-slot="profile-fields">
      <ProfileFieldGroups fields={fields}>
        {items => (
          <dl className="flex flex-col gap-3 text-sm">
            {items.map(field => (
              <div className="flex min-w-0 flex-col gap-0.5" key={field.id}>
                <dt className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <span className="min-w-0 wrap-anywhere">
                    {resolveProfileFieldText(field.label, locale)}
                  </span>
                  <AudienceHint audience={field.audience} />
                </dt>
                <dd className="text-foreground min-w-0 leading-relaxed">
                  <ProfileFieldValue field={field} />
                </dd>
              </div>
            ))}
          </dl>
        )}
      </ProfileFieldGroups>
    </div>
  );
};
