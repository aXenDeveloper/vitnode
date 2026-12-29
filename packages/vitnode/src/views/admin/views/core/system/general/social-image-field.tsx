import { ImageIcon, ImagesIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import type { ItemAutoFormComponentProps } from "@/components/form/auto-form";

import { AutoFormDesc } from "@/components/form/common/desc";
import { AutoFormTip } from "@/components/form/common/tip";
import { ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import { FormControl, FormMessage } from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import type { GeneralFormValues, SocialImageMode } from "./general-model";

import { ImagePickerDialog, ImageThumb, useGeneralImages } from "./image-field";

const MODES: SocialImageMode[] = ["inherit", "generated", "image", "none"];

/**
 * The default social image: inherit the config, generate the card, a chosen
 * image, or none. A page's own image always wins over any of these.
 */
export const SocialImageField = ({
  description,
  field,
  inheritedLabel,
  label,
  tip,
}: ItemAutoFormComponentProps & { inheritedLabel: string }) => {
  const t = useTranslations("admin.system.general.fields.social_image");
  const tImage = useTranslations("admin.system.general.image");
  const { images } = useGeneralImages();
  const [open, setOpen] = React.useState(false);
  const value = field.value as GeneralFormValues["socialImage"];
  const image = value.fileId === null ? undefined : images.get(value.fileId);
  const set = (next: GeneralFormValues["socialImage"]) => {
    field.onChange(next);
    field.onBlur();
  };
  const groupId = React.useId();
  const optionId = (mode: SocialImageMode) => `${groupId}-${mode}`;

  return (
    <>
      <div className="flex items-center gap-2">
        <p
          className="text-sm leading-snug font-medium"
          id={`${groupId}-legend`}
        >
          {label}
        </p>
        <AutoFormTip labelId={`${groupId}-legend`}>{tip}</AutoFormTip>
      </div>
      <FormControl>
        <RadioGroup
          aria-labelledby={`${groupId}-legend`}
          className="gap-2"
          onValueChange={mode => {
            const next = mode as SocialImageMode;
            set({ fileId: next === "image" ? value.fileId : null, mode: next });
            if (next === "image" && value.fileId === null) setOpen(true);
          }}
          value={value.mode}
        >
          {MODES.map(mode => (
            <div className="flex items-start gap-3" key={mode}>
              <RadioGroupItem
                aria-label={t(`modes.${mode}.label`)}
                className="mt-0.5"
                id={optionId(mode)}
                value={mode}
              />
              <Label
                className="flex flex-col items-start gap-0.5 font-normal"
                htmlFor={optionId(mode)}
              >
                <span className="font-medium">{t(`modes.${mode}.label`)}</span>
                <span className="text-muted-foreground text-sm leading-relaxed">
                  {mode === "inherit"
                    ? inheritedLabel
                    : t(`modes.${mode}.desc`)}
                </span>
              </Label>
            </div>
          ))}
        </RadioGroup>
      </FormControl>

      {value.mode === "image" ? (
        <div className="flex flex-wrap items-center gap-3 ps-7">
          <ImageThumb
            className="aspect-[1.91/1] h-16 w-auto"
            image={image}
            placeholder={
              <ImageIcon
                aria-hidden="true"
                className="size-5"
                weight="duotone"
              />
            }
          />
          <Button
            onClick={() => {
              setOpen(true);
            }}
            size="sm"
            type="button"
            variant="outline"
          >
            <ImagesIcon aria-hidden="true" weight="duotone" />
            <ActionSwapText
              value={value.fileId === null ? "choose" : "replace"}
            >
              {value.fileId === null ? tImage("choose") : tImage("replace")}
            </ActionSwapText>
          </Button>
        </div>
      ) : null}

      {!!description && <AutoFormDesc>{description}</AutoFormDesc>}
      <FormMessage />
      <ImagePickerDialog
        kind="socialImage"
        onOpenChange={setOpen}
        onPick={picked => {
          set({ fileId: picked.id, mode: "image" });
        }}
        open={open}
        selectedId={value.fileId}
      />
    </>
  );
};
