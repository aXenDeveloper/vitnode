import { HardDriveIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { TestIntegrationDialog } from "../test-integration-dialog";

const ContentTestStorage = React.lazy(async () =>
  import("./content").then(module => ({
    default: module.ContentTestStorage,
  })),
);

export const TestStorageAction = () => {
  const t = useTranslations("admin.system.integrations.storage.test");

  return (
    <TestIntegrationDialog
      description={t("desc")}
      icon={HardDriveIcon}
      label={t("label")}
      title={t("title")}
    >
      <ContentTestStorage />
    </TestIntegrationDialog>
  );
};
