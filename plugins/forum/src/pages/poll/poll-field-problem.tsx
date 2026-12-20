import { useTranslations } from "use-intl";
const KNOWN_ERRORS = new Set([
  "closes_at_past",
  "duplicate_option",
  "max_choices",
  "option_empty",
  "option_too_long",
  "options_max",
  "options_min",
  "question_empty",
  "question_too_long",
  "unknown_option",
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
