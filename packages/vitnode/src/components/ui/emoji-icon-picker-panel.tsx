import type {
  EmojiIconValue,
  PhosphorIconWeight,
} from "@vitnode/api/lib/emoji-icon";

import { ShapesIcon, SmileyIcon } from "@phosphor-icons/react/ssr";
import { phosphorIconValue } from "@vitnode/api/lib/emoji-icon";
import React from "react";
import { useTranslations } from "use-intl";

import { isCoarsePointer } from "@/lib/coarse-pointer";

import type { EmojiIconPickerKind } from "./emoji-icon-picker-kinds";

import { EMOJI_ICON_PICKER_KINDS } from "./emoji-icon-picker-kinds";
import { EmojiPicker } from "./emoji-picker";
import { IconPicker } from "./icon-picker";
import { Tabs, TabsContent, TabsList, TabsPanels, TabsTrigger } from "./tabs";

const PANEL_HEIGHT = 288;

const EmojiPanel = ({
  onChange,
}: {
  onChange: (value: EmojiIconValue) => void;
}) => (
  <EmojiPicker
    autoFocus={!isCoarsePointer()}
    height={PANEL_HEIGHT}
    onSelect={emoji => onChange({ type: "emoji", value: emoji })}
  />
);

const IconPanel = ({
  iconWeights,
  icons,
  onChange,
  value,
}: {
  icons?: readonly string[];
  iconWeights?: readonly PhosphorIconWeight[];
  onChange: (value: EmojiIconValue) => void;
  value?: EmojiIconValue;
}) => (
  <IconPicker
    autoFocus={!isCoarsePointer()}
    height={PANEL_HEIGHT}
    icons={icons}
    onSelect={(name, weight) => onChange(phosphorIconValue(name, weight))}
    value={value?.type === "icon" ? value.value : undefined}
    weight={value?.type === "icon" ? (value.weight ?? "duotone") : undefined}
    weights={iconWeights}
  />
);

export const EmojiIconPickerPanel = ({
  allow = EMOJI_ICON_PICKER_KINDS,
  iconWeights,
  icons,
  onChange,
  value,
}: {
  allow?: readonly EmojiIconPickerKind[];
  icons?: readonly string[];
  /** The icon weights to choose from; both by default. */
  iconWeights?: readonly PhosphorIconWeight[];
  onChange: (value: EmojiIconValue | undefined) => void;
  value?: EmojiIconValue;
}) => {
  const t = useTranslations("core.global.emoji_icon_picker");
  const [mode, setMode] = React.useState<string>(
    allow.includes(value?.type ?? "emoji")
      ? (value?.type ?? "emoji")
      : allow[0],
  );

  // One kind on its own needs no tab strip to switch between.
  if (allow.length === 1) {
    return allow[0] === "emoji" ? (
      <EmojiPanel onChange={onChange} />
    ) : (
      <IconPanel
        icons={icons}
        iconWeights={iconWeights}
        onChange={onChange}
        value={value}
      />
    );
  }

  return (
    <Tabs
      className="gap-0"
      onValueChange={next => setMode(String(next))}
      value={mode}
    >
      <div className="flex items-center gap-2 border-b p-2">
        <TabsList className="flex-1">
          <TabsTrigger value="emoji">
            <SmileyIcon aria-hidden weight="duotone" />
            {t("emoji")}
          </TabsTrigger>
          <TabsTrigger value="icon">
            <ShapesIcon aria-hidden weight="duotone" />
            {t("icon")}
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsPanels>
        <TabsContent value="emoji">
          <EmojiPanel onChange={onChange} />
        </TabsContent>

        <TabsContent value="icon">
          <IconPanel
            icons={icons}
            iconWeights={iconWeights}
            onChange={onChange}
            value={value}
          />
        </TabsContent>
      </TabsPanels>
    </Tabs>
  );
};
