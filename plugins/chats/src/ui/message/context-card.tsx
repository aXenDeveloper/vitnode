import { LinkBreakIcon } from "@phosphor-icons/react/ssr";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useTranslations } from "use-intl";

import type { ContentCard } from "@/contract/messages";

/**
 * The page a message is about. The server resolves it for each reader, so one
 * who may no longer open the page sees neither its title nor its picture.
 */
export const ContextCard = ({ card }: { card: ContentCard }) => {
  const t = useTranslations("@vitnode/chats.thread");

  if (!card.available) {
    return (
      <div className="bg-card text-muted-foreground flex w-64 max-w-full items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-xs leading-relaxed">
        <LinkBreakIcon aria-hidden className="size-4 shrink-0" />
        {t("context.unavailable")}
      </div>
    );
  }

  return (
    <HrefLink
      className="bg-card text-card-foreground hover:bg-muted/50 flex w-64 max-w-full min-w-0 flex-col overflow-hidden rounded-xl border text-start transition-colors duration-150 motion-reduce:transition-none"
      href={card.url}
    >
      {card.imageUrl && (
        <img
          alt=""
          className="bg-muted aspect-video w-full object-cover"
          loading="lazy"
          src={card.imageUrl}
        />
      )}
      <span className="flex min-w-0 flex-col gap-0.5 px-3 py-2">
        <span className="line-clamp-2 text-sm font-medium">{card.title}</span>
        {card.excerpt && (
          <span className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
            {card.excerpt}
          </span>
        )}
      </span>
    </HrefLink>
  );
};
