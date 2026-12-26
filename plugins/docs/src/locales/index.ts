import type { LocaleMessagesMap } from "@vitnode/core/lib/i18n/types";

/** Documentation reader and AdminCP translations. */
const messages: LocaleMessagesMap = {
  en: async () => await import("./en.json", { with: { type: "json" } }),
  pl: async () => await import("./pl.json", { with: { type: "json" } }),
};

export default messages;
