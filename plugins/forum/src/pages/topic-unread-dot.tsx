import { useTranslations } from "use-intl";

/**
 * The unread marker; pressing it marks the topic read without opening it. It
 * hangs in the card's left padding, so the title starts at the same edge
 * whether the dot is there or not.
 */
export const UnreadDot = ({ onPress }: { onPress: () => void }) => {
  const t = useTranslations("@vitnode/forum.forums.feed");

  return (
    <button
      aria-label={t("mark_read")}
      className="group/dot focus-visible:outline-ring relative me-2 inline-flex size-2 items-center justify-center rounded-full align-middle before:absolute before:-inset-2 focus-visible:outline-2 focus-visible:outline-offset-4 pointer-coarse:before:-inset-y-5 pointer-coarse:before:-start-4"
      onClick={onPress}
      title={t("mark_read")}
      type="button"
    >
      <span
        aria-hidden="true"
        className="bg-primary size-2 rounded-full transition-[scale] duration-150 ease-out motion-safe:group-active/dot:scale-95"
      />
    </button>
  );
};
