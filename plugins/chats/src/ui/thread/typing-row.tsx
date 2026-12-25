import { useTranslations } from "use-intl";

import { useTyping } from "@/client/live-store";

import { personName, useThread } from "./thread-context";

/** Who is writing right now. It fills a line that is always there, so nothing moves. */
export const TypingRow = () => {
  const t = useTranslations("@vitnode/chats.thread.typing");
  const { conversationId, people } = useThread();
  const names = useTyping(conversationId).flatMap(id => {
    const person = people[id];

    return person ? [personName(person)] : [];
  });
  const text =
    names.length === 0
      ? null
      : names.length === 1
        ? t("one", { name: names[0] })
        : names.length === 2
          ? t("two", { first: names[0], second: names[1] })
          : t("many");

  if (text === null) return null;

  return (
    <div className="text-muted-foreground flex min-w-0 items-center gap-1.5 px-1 text-xs">
      <span aria-hidden className="flex gap-0.5">
        {["", "[animation-delay:150ms]", "[animation-delay:300ms]"].map(
          delay => (
            <span
              className={`size-1 animate-pulse rounded-full bg-current motion-reduce:animate-none ${delay}`}
              key={delay}
            />
          ),
        )}
      </span>
      <span className="truncate">{text}</span>
    </div>
  );
};
