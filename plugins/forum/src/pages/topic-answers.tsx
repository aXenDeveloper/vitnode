import {
  answerOf,
  readAnswers,
  readQuestions,
  validAnswer,
} from "@vitnode/api/content/containers/questions";
import { useTranslations } from "use-intl";

export const TopicAnswers = ({
  config,
  raw,
}: {
  config: unknown;
  raw: unknown;
}) => {
  const t = useTranslations("@vitnode/forum.topics.custom");
  const values = readAnswers(raw);
  if (!values) return null;
  const rows = (readQuestions(config) ?? []).flatMap(q => {
    const value = answerOf(values, q.id);
    if (!value || !validAnswer(q, value)) return [];
    return [
      <div className="grid min-w-0 gap-1" key={q.id}>
        <dt className="text-muted-foreground text-sm wrap-anywhere">
          {q.label}
        </dt>
        <dd className="wrap-anywhere whitespace-pre-wrap">
          {q.type === "checkbox" ? t("confirmed") : value}
        </dd>
      </div>,
    ];
  });
  if (!rows.length) return null;

  return (
    <dl className="bg-muted/30 mb-4 grid min-w-0 gap-3 rounded-xl border p-4 sm:grid-cols-2">
      {rows}
    </dl>
  );
};
