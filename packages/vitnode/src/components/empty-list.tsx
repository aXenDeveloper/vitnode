import { ArrowClockwiseIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "./ui/button";
import { Card, CardPanel } from "./ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./ui/empty";

/** Empty public list with a manual refresh of the current route and its query. Requires core.global messages. */
export const EmptyList = ({
  description,
  icon,
  illustration,
  queryKey,
  title,
}: {
  /** Explain when the list will have items. */
  description: string;
  /** Decorative icon embedded in the illustration. */
  icon: React.ReactNode;
  /** Artwork for this type of content. */
  illustration?: React.ComponentProps<typeof EmptyMedia>["illustration"];
  /** Query key or prefix to expire before refreshing the route. */
  queryKey: readonly unknown[];
  /** A short heading under the illustration. */
  title: string;
}) => {
  const t = useTranslations("core.global.empty_list");
  const router = useRouter();
  const client = useQueryClient();
  const [busy, start] = React.useTransition();
  const [status, setStatus] = React.useState<"checked" | "error">();
  const check = () =>
    start(async () => {
      try {
        await client.invalidateQueries({ queryKey }, { throwOnError: true });
        await router.invalidate();
        setStatus("checked");
      } catch {
        setStatus("error");
      }
    });
  return (
    <Card variant="secondary">
      <CardPanel>
        <Empty size="lg" className="pb-4 sm:pb-7">
          <EmptyHeader>
            <EmptyMedia variant="icon" illustration={illustration}>
              {icon}
            </EmptyMedia>
            <EmptyTitle render={<h2 />}>{title}</EmptyTitle>
            <EmptyDescription>{description}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-col">
            <Button isLoading={busy} onClick={check} variant="outline">
              <ArrowClockwiseIcon aria-hidden />
              {t("refresh")}
            </Button>
            <span
              className="text-muted-foreground min-h-5 text-xs"
              role="status"
            >
              {status && !busy ? t(status) : null}
            </span>
          </EmptyContent>
        </Empty>
      </CardPanel>
    </Card>
  );
};
