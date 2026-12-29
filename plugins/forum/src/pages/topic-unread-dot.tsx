import { useTranslations } from "use-intl";

/**
 * The unread marker; pressing it marks the topic read without opening it. It
 * sits beside the heading so the action is not read as part of the title.
 */
export const UnreadDot = ({
  onPress,
  titleId,
}: {
  onPress: () => void;
  titleId: string;
}) => {
  const t = useTranslations("@vitnode/forum.forums.feed");

  return (
    <button
      aria-describedby={titleId}
      aria-label={t("mark_read")}
      className="group/dot focus-visible:outline-ring -ms-2 inline-flex size-6 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1 pointer-coarse:-my-2 pointer-coarse:-ms-3 pointer-coarse:size-11"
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
