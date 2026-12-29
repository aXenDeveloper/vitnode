import { TranslateIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { Button } from "@/components/ui/button";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { FormSheetContent } from "@/views/admin/views/core/shared/form-sheet-content";

import { adminContentTranslationQueryOptions } from "./content-translation-query";

const ContentTranslationForm = React.lazy(async () =>
  import("./content-translation-form").then(module => ({
    default: module.ContentTranslationForm,
  })),
);

/** AdminCP sheet for site-wide automatic translation of public content. */
export const ContentTranslationSheet = ({
  adminUserId,
}: {
  adminUserId: AdminIdentity;
}) => {
  const t = useTranslations("admin.ai.content_translation");
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);

  const warm = () => {
    void import("./content-translation-form");
    void queryClient
      .query(adminContentTranslationQueryOptions({ adminUserId }))
      .catch(() => undefined);
  };

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger
        onFocus={warm}
        onPointerEnter={warm}
        render={<Button variant="outline" />}
      >
        <TranslateIcon aria-hidden="true" weight="duotone" />
        {t("open")}
      </SheetTrigger>
      <FormSheetContent description={t("desc")} rows={5} title={t("title")}>
        <ContentTranslationForm
          adminUserId={adminUserId}
          onSaved={() => {
            setOpen(false);
          }}
        />
      </FormSheetContent>
    </Sheet>
  );
};
