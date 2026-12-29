import { SlidersHorizontalIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Button } from "@/components/ui/button";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { FormSheetContent } from "@/views/admin/views/core/shared/form-sheet-content";

import type { AiSettingsFormProps } from "./settings-form-content";

import { adminAiSettingsQueryOptions } from "../ai-query";

const AiSettingsSheetBody = React.lazy(async () =>
  import("./settings-sheet-body").then(module => ({
    default: module.AiSettingsSheetBody,
  })),
);

export const AiSettingsSheet = ({
  adminUserId,
  onOpenChange,
  onSave,
  open,
}: Pick<AiSettingsFormProps, "onSave"> & {
  adminUserId: AdminIdentity;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) => {
  const t = useTranslations("admin.ai.settings");
  const queryClient = useQueryClient();

  const warm = () => {
    void import("./settings-sheet-body");
    void queryClient
      .query(adminAiSettingsQueryOptions({ adminUserId }))
      .catch(() => undefined);
  };

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetTrigger
        onFocus={warm}
        onPointerEnter={warm}
        render={<Button variant="outline" />}
      >
        <SlidersHorizontalIcon aria-hidden weight="duotone" />
        {t("open")}
      </SheetTrigger>
      <FormSheetContent description={t("desc")} rows={5} title={t("title")}>
        <AiSettingsSheetBody adminUserId={adminUserId} onSave={onSave} />
      </FormSheetContent>
    </Sheet>
  );
};
