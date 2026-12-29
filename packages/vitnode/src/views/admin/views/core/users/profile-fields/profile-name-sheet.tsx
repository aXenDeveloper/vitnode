import type {
  ProfileFieldCategory,
  ProfileNameKey,
} from "@vitnode/api/lib/profile-fields/contract";

import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormSelect } from "@/components/form/fields/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { resolveProfileFieldText } from "@/views/profile-fields/profile-fields-query";

import type { moveAdminProfileName } from "./profile-fields-mutations";

/** Account names have a category, but keep the account's own validation and privacy settings. */
export const ProfileNameSheet = ({
  open,
  onClose,
  categories,
  field,
  onSave,
}: {
  categories: ProfileFieldCategory[];
  field: { categoryId: number; key: ProfileNameKey };
  onClose: () => void;
  onSave: typeof moveAdminProfileName;
  open: boolean;
}) => {
  const locale = useLocale();
  const t = useTranslations("admin.profile_fields");
  return (
    <Sheet
      onOpenChange={next => {
        if (!next) onClose();
      }}
      open={open}
    >
      <SheetContent className="gap-0 data-[side=right]:w-full">
        <SheetHeader className="border-b pe-14">
          <SheetTitle>{t(`built_in.${field.key}`)}</SheetTitle>
          <SheetDescription>{t("built_in.desc")}</SheetDescription>
        </SheetHeader>
        <AutoForm
          className="flex min-h-0 flex-1 flex-col gap-0"
          fields={[
            {
              id: "categoryId",
              component: props => (
                <AutoFormSelect
                  {...props}
                  label={t("form.category")}
                  labels={categories.map(item => ({
                    label: resolveProfileFieldText(item.label, locale),
                    value: String(item.id),
                  }))}
                />
              ),
            },
          ]}
          formSchema={z.object({
            categoryId: z
              .enum(categories.map(item => String(item.id)))
              .default(String(field.categoryId)),
          })}
          key={field.key}
          layout={rendered => (
            <>
              <div className="flex-1 overflow-y-auto p-4">
                {rendered.categoryId}
              </div>
              <AutoFormSheetFooter submitLabel={t("form.submit_edit")} />
            </>
          )}
          onSubmit={async values => {
            const result = await onSave(field.key, Number(values.categoryId));
            if ("error" in result) {
              toast.error(t("form.error"), {
                description: t("form.error_desc"),
              });
              return;
            }
            toast.success(t("form.updated"), {
              description: t("form.updated_desc"),
            });
            onClose();
          }}
        />
      </SheetContent>
    </Sheet>
  );
};
