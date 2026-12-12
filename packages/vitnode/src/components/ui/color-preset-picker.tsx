import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cn } from "cn";
import { type Transition, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import { MotionFeatures } from "@/components/motion-features";

import {
  COLOR_PRESETS,
  type ColorPreset,
  getColorPresetId,
  getColorPresetValue,
} from "./color-presets";

const RING_SPRING: Transition = {
  type: "spring",
  stiffness: 360,
  damping: 32,
  mass: 0.6,
};

const ColorPresetSwatch = ({
  preset,
  ringLayoutId,
  selected,
}: {
  preset: ColorPreset;
  ringLayoutId: string;
  selected: boolean;
}) => {
  const t = useTranslations("core.global.color_presets");
  const reducedMotion = useReducedMotion();

  return (
    <RadioPrimitive.Root
      aria-label={t(preset.id)}
      className={cn(
        "focus-visible:ring-ring/50 ease-fluid relative aspect-square w-full cursor-pointer rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] transition-transform duration-150 outline-none focus-visible:ring-3 motion-safe:active:scale-90",
        !preset.value && "bg-foreground",
      )}
      style={preset.value ? { backgroundColor: preset.value } : undefined}
      value={preset.id}
    >
      {selected && (
        <m.span
          aria-hidden
          className="border-foreground/70 pointer-events-none absolute -inset-1 rounded-full border-2"
          layoutId={ringLayoutId}
          transition={reducedMotion ? { duration: 0 } : RING_SPRING}
        />
      )}
    </RadioPrimitive.Root>
  );
};

/**
 * A radio grid of VitNode's preset colors, each labelled with its translated
 * name. A ring marks the chosen swatch and glides to the next one. Calls
 * `onChange` with the chosen preset's color value.
 */
export const ColorPresetPicker = ({
  value = "",
  onChange,
  className,
}: {
  className?: string;
  onChange?: (value: string) => void;
  value?: string;
}) => {
  const t = useTranslations("core.global.color_presets");
  const ringLayoutId = `${React.useId()}-ring`;
  const selectedId = getColorPresetId(value);

  return (
    <MotionFeatures withLayoutAndDrag>
      <RadioGroupPrimitive
        aria-label={t("label")}
        className={cn(
          "grid w-60 grid-cols-6 gap-2.5 sm:w-56 sm:grid-cols-8 sm:gap-2",
          className,
        )}
        onValueChange={(next: unknown) => {
          if (typeof next === "string") onChange?.(getColorPresetValue(next));
        }}
        value={selectedId}
      >
        {COLOR_PRESETS.map(preset => (
          <ColorPresetSwatch
            key={preset.id}
            preset={preset}
            ringLayoutId={ringLayoutId}
            selected={preset.id === selectedId}
          />
        ))}
      </RadioGroupPrimitive>
    </MotionFeatures>
  );
};
