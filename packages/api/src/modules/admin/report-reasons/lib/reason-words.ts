import type { z } from "@hono/zod-openapi";

import type { ContentDatabase } from "@/content/server/service";

import { REPORT_REASON_WORDS } from "@/lib/moderation/report-reasons";
import { writeLanguageWords } from "@/lib/save-language-words";

import type { descriptionSchema, reasonBody } from "../report-reasons.schema";

const filledIn = (values: z.infer<typeof descriptionSchema>) =>
  values.filter(item => item.value.length > 0);

export const saveReasonWords = async (
  tx: ContentDatabase,
  reasonId: number,
  body: Partial<z.infer<typeof reasonBody>>,
) => {
  if (body.title !== undefined) {
    await writeLanguageWords(tx, {
      ...REPORT_REASON_WORDS,
      itemId: reasonId,
      values: filledIn(body.title),
      variable: "title",
    });
  }
  if (body.description !== undefined) {
    await writeLanguageWords(tx, {
      ...REPORT_REASON_WORDS,
      itemId: reasonId,
      values: filledIn(body.description),
      variable: "description",
    });
  }
};
