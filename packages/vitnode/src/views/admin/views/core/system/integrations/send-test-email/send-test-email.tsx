import { PaperPlaneTiltIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { SendTestEmail } from "./send-test-email-mutation";

import { TestIntegrationDialog } from "../test-integration-dialog";

const ContentSendTestEmail = React.lazy(async () =>
  import("./content").then(module => ({
    default: module.ContentSendTestEmail,
  })),
);

export const SendTestEmailAction = ({ onSend }: { onSend: SendTestEmail }) => {
  const t = useTranslations("admin.system.integrations.email.test");

  return (
    <TestIntegrationDialog
      description={t("desc")}
      icon={PaperPlaneTiltIcon}
      label={t("label")}
      title={t("title")}
    >
      <ContentSendTestEmail onSend={onSend} />
    </TestIntegrationDialog>
  );
};
