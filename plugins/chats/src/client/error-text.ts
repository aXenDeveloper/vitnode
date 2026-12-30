import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import type { ChatsErrorCode } from "@/contract/errors";

import { ChatsRequestError } from "./transport";

/** The namespace a component using {@link useChatsErrorText} must have loaded. */
export const CHATS_ERROR_NAMESPACE = "@vitnode/chats.errors";
const DAY_MS = 86_400_000;

/**
 * Turns a failed request into a sentence for the member. A refusal that ends at
 * a known time says when. Anything that is not a refusal reads as the server
 * not being reached.
 */
export const useChatsErrorText = (): ((error: unknown) => string) => {
  const t = useTranslations("@vitnode/chats.errors");
  const format = useFormatter();

  return React.useCallback(
    (error: unknown) => {
      const refusal = error instanceof ChatsRequestError ? error : null;
      const code: "unknown" | ChatsErrorCode = refusal?.code ?? "unknown";
      const retryAt = refusal?.retryAt ?? null;
      const values = {
        limit: refusal?.limit ?? 0,
        time: retryAt
          ? format.dateTime(retryAt, {
              ...(retryAt.getTime() - Date.now() > DAY_MS / 2
                ? { day: "numeric", month: "short" }
                : {}),
              hour: "numeric",
              minute: "numeric",
            })
          : "",
      };
      const timed = `${code}_until` as Parameters<typeof t>[0];

      return retryAt && t.has(timed) ? t(timed, values) : t(code, values);
    },
    [format, t],
  );
};
