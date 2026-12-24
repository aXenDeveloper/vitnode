import { SparkleIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { TestIntegrationDialog } from "../test-integration-dialog";

const ContentTestAI = React.lazy(async () =>
  import("./content").then(module => ({
    default: module.ContentTestAI,
  })),
);

export interface TestAIModel {
  id: string;
  name: string;
}

export const TestAIAction = ({ models }: { models: TestAIModel[] }) => {
  const t = useTranslations("admin.system.integrations.ai.test");

  return (
    <TestIntegrationDialog
      description={t("desc")}
      icon={SparkleIcon}
      label={t("label")}
      title={t("title")}
    >
      <ContentTestAI models={models} />
    </TestIntegrationDialog>
  );
};
