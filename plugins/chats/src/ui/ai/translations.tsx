import type { RichTextDocument } from "@vitnode/api/content/rich-text/document";

import React from "react";

import type { ChatMessage } from "@/contract/messages";

export interface TranslationEntry {
  body: null | RichTextDocument;
  sourceLocale: null | string;
  status: "failed" | "loading" | "skipped" | "translated";
  /** The message version it belongs to; an edited message is translated again. */
  version: number;
}

export interface TranslationsValue {
  entries: Readonly<Record<number, TranslationEntry>>;
  /** Translate this message even if automatic translation would skip it. */
  request: (message: ChatMessage) => void;
  /** Show the original above its translation instead of only the translation. */
  showsBoth: boolean;
}

const TranslationsContext = React.createContext<null | TranslationsValue>(null);

export const TranslationsProvider = TranslationsContext.Provider;

export const useTranslationsContext = () => React.use(TranslationsContext);

/** The translation of one message, if it still belongs to the text on screen. */
export const useMessageTranslation = (
  message: ChatMessage,
): null | TranslationEntry => {
  const entry = React.use(TranslationsContext)?.entries[message.id];

  return entry?.version === message.version ? entry : null;
};
