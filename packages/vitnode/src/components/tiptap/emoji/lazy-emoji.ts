import type {
  EmojiItem,
  EmojiOptions,
  EmojiStorage,
} from "@tiptap/extension-emoji";

import { Emoji, gitHubEmojis } from "@tiptap/extension-emoji";
import { isEmojiSupported } from "is-emoji-supported";

let samples: Map<number, string> | undefined;
const versionSupport = new Map<number, boolean>();

/** Whether the system font draws emoji of this Unicode version, tested once. */
const isVersionSupported = (version: number): boolean => {
  const known = versionSupport.get(version);
  if (known !== undefined) return known;
  samples ??= new Map(
    gitHubEmojis
      .toReversed()
      .flatMap(item =>
        item.version !== undefined && item.emoji
          ? [[item.version, item.emoji] as const]
          : [],
      ),
  );
  const sample = samples.get(version);
  const supported = sample ? isEmojiSupported(sample) : false;
  versionSupport.set(version, supported);

  return supported;
};

/**
 * Tiptap's emoji node, testing font support only when an emoji renders and
 * once per page. Upstream draws one emoji per Unicode version on a canvas for
 * every editor it creates, which stalls opening a reply form.
 */
export const LazyEmoji = Emoji.extend<EmojiOptions, EmojiStorage>({
  addStorage() {
    return {
      emojis: this.options.emojis,
      isSupported: (item: EmojiItem) =>
        item.version ? isVersionSupported(item.version) : false,
    };
  },
});
