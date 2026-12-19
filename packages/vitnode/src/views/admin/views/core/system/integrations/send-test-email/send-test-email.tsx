import { PaperPlaneTiltIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

import type { SendTestEmail } from "./send-test-email-mutation";

const ContentSendTestEmail = React.lazy(async () =>
  import("./content").then(module => ({
    default: module.ContentSendTestEmail,
  })),
);

export const SendTestEmailAction = ({ onSend }: { onSend: SendTestEmail }) => {
  const t = useTranslations("admin.system.integrations.email.test");

  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <PaperPlaneTiltIcon aria-hidden weight="duotone" />
        {t("label")}
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PaperPlaneTiltIcon
              aria-hidden
              className="size-5"
              weight="duotone"
            />
            {t("title")}
          </DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>

        <React.Suspense
          fallback={
            <div className="flex items-center justify-center">
              <Spinner size="xl" />
            </div>
          }
        >
          <ContentSendTestEmail onSend={onSend} />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};
