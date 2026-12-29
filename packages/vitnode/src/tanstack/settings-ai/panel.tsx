import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import { AiUsageContent } from "@/views/auth/settings/ai/ai-usage-content";
import { aiUsageQueryOptions } from "@/views/auth/settings/ai/ai-usage-query";
import { SettingsPageHeading } from "@/views/auth/settings/settings-page-heading";

const AiUsageHeading = () => {
  const t = useTranslations("core.auth.settings.ai");

  return <SettingsPageHeading page="ai" title={t("title")} />;
};

export const AiUsagePanelContent = ({ userId }: { userId: number }) => {
  const { data: usage } = useSuspenseQuery(aiUsageQueryOptions({ userId }));

  return (
    <>
      <AiUsageHeading />
      <AiUsageContent usage={usage} userId={userId} />
    </>
  );
};
