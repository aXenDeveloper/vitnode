import { useTranslations } from "use-intl";

import { FORUM_POLL_ERROR_CODES, FORUM_POLL_ERRORS } from "@/polls/contract";

const KNOWN_ERRORS = new Set<string>([
  ...Object.values(FORUM_POLL_ERRORS),
  ...FORUM_POLL_ERROR_CODES,
  "filtered_word",
  "unknown",
]);

/** One inline error, announced when it appears. */
export const FieldProblem = ({
  id,
  message,
}: {
  id: string;
  message?: string;
}) => {
  const t = useTranslations("@vitnode/forum.polls.errors");
  if (!message) return null;

  return (
    <p
      className="text-destructive text-sm leading-relaxed"
      id={id}
      role="alert"
    >
      {t(KNOWN_ERRORS.has(message) ? (message as "option_empty") : "invalid")}
    </p>
  );
};
