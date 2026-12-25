import { ArrowClockwiseIcon, TranslateIcon } from "@phosphor-icons/react/ssr";
import { ActionSwapText } from "@vitnode/core/components/ui/action-swap";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { ChatMessage, ChatPeople } from "@/contract/messages";

import { useMessageFlag } from "../message/flags";
import { ChatRichText } from "../message/rich-text";
import { useMessageTranslation, useTranslationsContext } from "./translations";

const NOTE_BUTTON_CLASS =
  "relative cursor-pointer touch-manipulation font-medium underline-offset-3 after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline pointer-fine:after:hidden";

const useLanguageName = () => {
  const locale = useLocale();

  return React.useCallback(
    (code: string): string => {
      try {
        return (
          new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code
        );
      } catch {
        return code;
      }
    },
    [locale],
  );
};

/**
 * A message's text with its translation, when there is one. The original is
 * always at hand, and nothing here changes the message or its read state.
 */
export const TranslatedBody = ({
  message,
  people,
  viewerId,
}: {
  message: ChatMessage;
  people: ChatPeople;
  viewerId: number;
}) => {
  const t = useTranslations("@vitnode/chats.ai.translation");
  const languageName = useLanguageName();
  const translations = useTranslationsContext();
  const entry = useMessageTranslation(message);
  const [showsOriginal, toggleOriginal] = useMessageFlag(
    `message:${message.id}:original`,
  );
  if (!message.body) return null;

  const original = (
    <ChatRichText
      content={message.body}
      flagPrefix={`message:${message.id}`}
      people={people}
      viewerId={viewerId}
    />
  );
  if (!entry || entry.status === "skipped") return original;

  if (entry.status !== "translated" || !entry.body) {
    return (
      <>
        {original}
        <p className="mt-1 flex items-center gap-1.5 text-xs">
          <TranslateIcon aria-hidden className="size-3.5 shrink-0" />
          {entry.status === "loading" ? (
            <span role="status">{t("loading")}</span>
          ) : (
            <>
              <span>{t("failed")}</span>
              <button
                className={`${NOTE_BUTTON_CLASS} inline-flex items-center gap-1`}
                onClick={() => translations?.request(message)}
                type="button"
              >
                <ArrowClockwiseIcon aria-hidden className="size-3" />
                {t("retry")}
              </button>
            </>
          )}
        </p>
      </>
    );
  }

  const showsBoth = translations?.showsBoth ?? false;
  const translated = (
    <ChatRichText
      content={entry.body}
      flagPrefix={`message:${message.id}:translated`}
      people={people}
      viewerId={viewerId}
    />
  );
  const value = showsOriginal ? "translation" : "original";

  return (
    <>
      {showsBoth ? (
        <>
          {original}
          <div className="mt-2 border-t border-current/20 pt-2">
            {translated}
          </div>
        </>
      ) : showsOriginal ? (
        original
      ) : (
        translated
      )}
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs">
        <TranslateIcon aria-hidden className="size-3.5 shrink-0" />
        <span>
          {entry.sourceLocale
            ? t("from", { language: languageName(entry.sourceLocale) })
            : t("translated")}
        </span>
        {!showsBoth && (
          <button
            className={NOTE_BUTTON_CLASS}
            onClick={() => {
              toggleOriginal();
            }}
            type="button"
          >
            <ActionSwapText value={value}>{t(`show_${value}`)}</ActionSwapText>
          </button>
        )}
      </p>
    </>
  );
};
