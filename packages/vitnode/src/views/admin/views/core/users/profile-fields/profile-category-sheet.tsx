import type { ProfileFieldCategory } from "@vitnode/api/lib/profile-fields/contract";

import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import { PROFILE_FIELD_LIMITS } from "@vitnode/api/lib/profile-fields/contract";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormInput } from "@/components/form/fields/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { adminErrorCodeOf } from "@/views/admin/views/core/shared/admin-mutation";

import type { saveAdminProfileCategory } from "./profile-fields-mutations";

/** Names are stored once per category, even while the category is empty. */
export const ProfileCategorySheet = ({
  open,
  onClose,
  category,
  onSave,
}: {
  category?: ProfileFieldCategory;
  onClose: () => void;
  onSave: typeof saveAdminProfileCategory;
  open: boolean;
}) => {
  const t = useTranslations("admin.profile_fields.categories");
  const createdId = React.useRef<null | number>(null);
  const errors = useTranslations("core.global.errors");
  const schema = z.object({
    label: multiLangValueSchema({
      maxLength: PROFILE_FIELD_LIMITS.labelMaxLength,
    })
      .refine(items => items.some(item => item.value.trim()), {
        message: errors("field_required"),
      })
      .default(category?.label ?? []),
  });
  return (
    <Sheet
      onOpenChange={next => {
        if (!next) onClose();
      }}
      open={open}
    >
      <SheetContent
        className="gap-0 data-[side=right]:w-full"
        finalFocus={() => {
          if (createdId.current === null) return true;
          const heading = document.getElementById(
            `profile-category-${createdId.current}`,
          );
          createdId.current = null;
          heading?.scrollIntoView({ block: "center" });
          return heading ?? true;
        }}
      >
        <SheetHeader className="border-b pe-14">
          <SheetTitle>{category ? t("edit") : t("create")}</SheetTitle>
          <SheetDescription>{t("desc")}</SheetDescription>
        </SheetHeader>
        <AutoForm
          className="flex min-h-0 flex-1 flex-col gap-0"
          fields={[
            {
              id: "label",
              component: props => (
                <AutoFormInput {...props} label={t("name")} multiLang />
              ),
            },
          ]}
          formSchema={schema}
          key={category?.id ?? "create"}
          layout={rendered => (
            <>
              <div className="flex-1 overflow-y-auto p-4">{rendered.label}</div>
              <AutoFormSheetFooter
                submitLabel={category ? t("save") : t("create")}
              />
            </>
          )}
          onSubmit={async values => {
            const result = await onSave(
              { label: values.label.filter(item => item.value.trim()) },
              category?.id,
            );
            if ("error" in result) {
              toast.error(t("error"), {
                description:
                  adminErrorCodeOf(result.error.message) === "limit_reached"
                    ? t("limit", { max: PROFILE_FIELD_LIMITS.maxCategories })
                    : t("error_desc"),
              });
              return;
            }
            if (!category) createdId.current = result.data.id;
            toast.success(category ? t("updated") : t("created"), {
              description: category ? t("updated_desc") : t("created_desc"),
            });
            onClose();
          }}
        />
      </SheetContent>
    </Sheet>
  );
};
