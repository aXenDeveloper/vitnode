import { EmojiPicker as Picker } from "@ferrucc-io/emoji-picker";
import React from "react";
import { useTranslations } from "use-intl";

import { textFieldControlClassName } from "./field-styles";

export const EMOJI_PICKER_EMOJIS_PER_ROW = 9;
export const EMOJI_PICKER_EMOJI_SIZE = 30;
export const EMOJI_PICKER_LIST_HEIGHT = 288;
const inputClassName = `${textFieldControlClassName} dark:text-card-foreground placeholder:text-muted-foreground dark:placeholder:text-muted-foreground h-9 ps-8 text-base focus:ring-0 pointer-fine:text-sm`;

/** Keep the editor and form search fields in sync with the icon grid. */
export const EmojiPickerSearch = ({
  autoFocus,
  placeholder,
}: {
  autoFocus?: boolean;
  placeholder: string;
}) => (
  <Picker.Header className="[&_svg]:text-muted-foreground p-2">
    <Picker.Input
      aria-label={placeholder}
      autoFocus={autoFocus}
      className={inputClassName}
      placeholder={placeholder}
    />
  </Picker.Header>
);

/**
 * A searchable emoji grid. Calls `onSelect` with the picked emoji; `height` is
 * the list height in pixels, default `288`.
 */
export const EmojiPicker = ({
  autoFocus,
  height = EMOJI_PICKER_LIST_HEIGHT,
  onSelect,
}: {
  autoFocus?: boolean;
  height?: number;
  onSelect: (emoji: string) => void;
}) => {
  const t = useTranslations("core.global.emoji_icon_picker");

  return (
    <Picker
      className="h-auto w-full rounded-none border-0 bg-transparent shadow-none focus:ring-0"
      emojiSize={EMOJI_PICKER_EMOJI_SIZE}
      emojisPerRow={EMOJI_PICKER_EMOJIS_PER_ROW}
      onEmojiSelect={onSelect}
    >
      <EmojiPickerSearch
        autoFocus={autoFocus}
        placeholder={t("search_emoji")}
      />

      <Picker.Group>
        <Picker.List containerHeight={height} />
      </Picker.Group>

      <div className="bg-muted/50 text-foreground flex h-11 items-center gap-1 border-t px-3">
        <Picker.Preview className="min-w-0 flex-1 border-0 bg-transparent p-0 dark:bg-transparent">
          {({ previewedEmoji }) => (
            <span className="flex min-w-0 items-center gap-2">
              {previewedEmoji ? (
                <>
                  <span aria-hidden className="text-lg leading-none">
                    {previewedEmoji.emoji}
                  </span>
                  <span className="text-muted-foreground truncate text-xs">
                    {previewedEmoji.name}
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground truncate text-xs">
                  {t("hint_emoji")}
                </span>
              )}
            </span>
          )}
        </Picker.Preview>

        <div aria-label={t("skin_tone")} className="shrink-0" role="group">
          <Picker.SkinTone />
        </div>
      </div>
    </Picker>
  );
};
