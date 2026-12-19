import {
  DeviceMobileIcon,
  ImagesIcon,
  UploadIcon,
} from "@phosphor-icons/react/ssr";
import { formatBytes } from "@vitnode/api/lib/format-bytes";
import { SITE_SETTINGS_UPLOAD_LIMITS } from "@vitnode/api/lib/site-settings";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormLabel } from "@/components/form/common/label";
import { Button } from "@/components/ui/button";
import { FormMessage, useFormField } from "@/components/ui/form";
import { adminErrorBodyOf } from "@/views/admin/views/core/shared/admin-mutation";

import type { GeneralFormValues } from "./general-model";
import type {
  SiteSettingsAdminImage,
  SiteSettingsErrorBody,
} from "./general-query";

import { AppIconGenerationError, generateAppIcons } from "./app-icon";
import { uploadAdminSiteAppIcon } from "./general-query";
import { ImagePickerDialog, ImageThumb, useGeneralImages } from "./image-field";

const SOURCE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/**
 * The installable app's icon: one square source, picked from the library or
 * uploaded, turned into 192x192 and 512x512 PNGs in the browser and stored
 * together. The draft holds both ids; a save publishes them.
 */
export const AppIconField = ({
  description,
  field,
  label,
  tip,
}: ItemAutoFormComponentProps) => {
  const t = useTranslations("admin.system.general.fields.app_icon");
  const tInherit = useTranslations("admin.system.general.inherit");
  const { images, remember } = useGeneralImages();
  const [open, setOpen] = React.useState(false);
  const { error, formDescriptionId, formItemId, formMessageId } =
    useFormField();
  const describedBy = error
    ? `${formDescriptionId} ${formMessageId}`
    : formDescriptionId;
  const [isWorking, setIsWorking] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const value = field.value as GeneralFormValues["appIcon"];
  const icon = value ? images.get(value.icon512FileId) : undefined;

  const fromSource = async (source: Blob | string) => {
    setIsWorking(true);
    try {
      const generated = await generateAppIcons(source);
      const result = await uploadAdminSiteAppIcon(generated);
      if ("error" in result) {
        toast.error(t("errors.title"), {
          description:
            adminErrorBodyOf<SiteSettingsErrorBody>(result.error.message)
              ?.message ?? t("errors.upload"),
        });

        return;
      }
      remember([result.data.icon192, result.data.icon512]);
      field.onChange({
        icon192FileId: result.data.icon192.id,
        icon512FileId: result.data.icon512.id,
      } satisfies GeneralFormValues["appIcon"]);
      field.onBlur();
      if (generated.cropped || generated.upscaled) {
        toast.info(t("generated.title"), {
          description: [
            generated.cropped ? t("generated.cropped") : null,
            generated.upscaled ? t("generated.upscaled") : null,
          ]
            .filter(Boolean)
            .join(" "),
        });
      }
    } catch (error) {
      toast.error(t("errors.title"), {
        description:
          error instanceof AppIconGenerationError
            ? t(`errors.${error.reason}`)
            : t("errors.upload"),
      });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <>
      <AutoFormLabel htmlFor={undefined} isOptional tip={tip}>
        {label}
      </AutoFormLabel>
      <div
        aria-describedby={describedBy}
        aria-labelledby={`${formItemId}-label`}
        className="flex flex-wrap items-center gap-3"
        id={formItemId}
        role="group"
      >
        <ImageThumb
          className="rounded-2xl"
          image={icon}
          placeholder={
            <DeviceMobileIcon
              aria-hidden="true"
              className="size-5"
              weight="duotone"
            />
          }
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-muted-foreground text-sm leading-relaxed">
            {value ? t("custom") : t("inherited")}
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              accept={SOURCE_TYPES.join(",")}
              hidden
              onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > SITE_SETTINGS_UPLOAD_LIMITS.imageMaxBytes) {
                  toast.error(t("errors.title"), {
                    description: t("errors.size", {
                      max: formatBytes(
                        SITE_SETTINGS_UPLOAD_LIMITS.imageMaxBytes,
                      ),
                    }),
                  });

                  return;
                }
                void fromSource(file);
              }}
              ref={input}
              tabIndex={-1}
              type="file"
            />
            <Button
              disabled={isWorking}
              onClick={() => {
                setOpen(true);
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              <ImagesIcon aria-hidden="true" weight="duotone" />
              {t("choose")}
            </Button>
            <Button
              isLoading={isWorking}
              onClick={() => input.current?.click()}
              size="sm"
              type="button"
              variant="outline"
            >
              <UploadIcon aria-hidden="true" weight="duotone" />
              {t("upload")}
            </Button>
            {value ? (
              <Button
                disabled={isWorking}
                onClick={() => {
                  field.onChange(null);
                  field.onBlur();
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                {tInherit("use_default")}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
      <ImagePickerDialog
        kind="logo"
        onOpenChange={setOpen}
        onPick={(picked: SiteSettingsAdminImage) => {
          if (picked.url) void fromSource(picked.url);
        }}
        open={open}
        selectedId={null}
      />
    </>
  );
};
