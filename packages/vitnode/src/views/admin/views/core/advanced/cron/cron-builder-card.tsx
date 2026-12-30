import { CalendarCheckIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { CronBuilder } from "@/components/ui/cron-builder";

const NIGHTLY = "0 3 * * *";

export const CronBuilderCard = () => {
  const t = useTranslations("admin.advanced.cron.builder");
  const [expression, setExpression] = React.useState<null | string>(NIGHTLY);

  return (
    <Card variant="secondary">
      <CardHeader>
        <CardIcon>
          <CalendarCheckIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>{t("title")}</CardTitle>
        <CardDescription>{t("help")}</CardDescription>
        <CardAction>
          <CopyButton
            content={expression ?? ""}
            disabled={!expression}
            size="sm"
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        <CronBuilder
          className="mx-auto max-w-2xl"
          defaultValue={NIGHTLY}
          onValueChange={setExpression}
        />
      </CardContent>
    </Card>
  );
};
