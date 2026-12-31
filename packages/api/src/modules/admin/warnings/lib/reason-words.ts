import type { z } from "@hono/zod-openapi";

import type { ContentDatabase } from "@/content/server/service";

import { WARNING_REASON_WORDS } from "@/lib/moderation/warnings/reasons";
import { writeLanguageWords } from "@/lib/save-language-words";

import type { reasonBody } from "../warning-reasons.schema";

export const saveReasonWords = async (
  tx: ContentDatabase,
  reasonId: number,
  body: Partial<z.infer<typeof reasonBody>>,
) => {
  await Promise.all(
    (["title", "description", "message"] as const).map(async variable => {
      const values = body[variable];
      if (values === undefined) return;
      await writeLanguageWords(tx, {
        ...WARNING_REASON_WORDS,
        itemId: reasonId,
        values: values.filter(item => item.value.length > 0),
        variable,
      });
    }),
  );
};
