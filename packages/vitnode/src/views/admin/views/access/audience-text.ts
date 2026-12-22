import type { ContentAccessAudience } from "@vitnode/api/content/access/policy";
import type { ContentAccessAdminRole } from "@vitnode/api/content/access/schemas";

import { isContentAccessAudienceNobody } from "@vitnode/api/content/access/policy";
import { useLocale, useTranslations } from "use-intl";

import { roleOptionName } from "@/components/form/fields/roles";

/**
 * Names an audience in full, roles included: "Everyone", "Guests only",
 * "Guests and members with VIP", "Nobody". `roles` are the roles the response
 * listed; an id missing from it reads as a deleted role.
 */
export const useContentAccessAudienceText = (
  roles: readonly ContentAccessAdminRole[],
) => {
  const t = useTranslations("core.access.admin");
  const locale = useLocale();

  return (audience: ContentAccessAudience): string => {
    if (audience.mode !== "roles") return t(`audience.${audience.mode}`);
    if (isContentAccessAudienceNobody(audience)) return t("audience.nobody");
    if (audience.roleIds.length === 0) return t("audience.guests");

    const names = audience.roleIds.map(id => {
      const role = roles.find(candidate => candidate.id === id);

      return role ? roleOptionName(role, locale) : t("deleted_role");
    });

    return t(
      audience.includeGuests ? "audience.guests_roles" : "audience.roles",
      {
        roles: names.join(", "),
      },
    );
  };
};
