import { GearIcon } from "@phosphor-icons/react/ssr";
import { SettingsGroup } from "@vitnode/core/views/auth/settings/settings-group";
import { LoadErrorEmpty } from "@vitnode/core/views/error/load-error";
import { useTranslations } from "use-intl";

import type { ViewerProfile } from "@/contract/settings";

import { useViewerProfile } from "@/client/queries";

import { PreferenceRowsSkeleton } from "./preference-rows";

/** Renders settings once the viewer's profile is there, with their size held until then. */
export const ProfileGate = ({
  children,
  rows,
  title,
}: {
  children: (profile: ViewerProfile) => null | React.ReactElement;
  rows: number;
  title: string;
}) => {
  const t = useTranslations("@vitnode/chats.settings");
  const query = useViewerProfile();
  if (query.data) return children(query.data);

  return (
    <SettingsGroup title={title}>
      {query.isError ? (
        <li>
          <LoadErrorEmpty
            description={t("load_error.desc")}
            icon={<GearIcon aria-hidden="true" weight="duotone" />}
            retry={{
              isLoading: query.isFetching,
              label: t("load_error.retry"),
              onClick: () => void query.refetch(),
            }}
            title={t("load_error.title")}
          />
        </li>
      ) : (
        <PreferenceRowsSkeleton rows={rows} />
      )}
    </SettingsGroup>
  );
};
