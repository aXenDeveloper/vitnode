import { Spinner } from "@vitnode/core/components/ui/spinner";
import React from "react";

const EmojiPicker = React.lazy(async () => {
  const { EmojiPicker: Picker } =
    await import("@vitnode/core/components/ui/emoji-picker");

  return { default: Picker };
});

/** The emoji grid with its data, loaded when first shown, in a box of its final size. */
export const LazyEmojiPicker = (
  props: React.ComponentProps<typeof EmojiPicker>,
) => (
  <React.Suspense
    fallback={
      <div className="flex h-85 items-center justify-center" role="status">
        <Spinner />
      </div>
    }
  >
    <EmojiPicker {...props} />
  </React.Suspense>
);
