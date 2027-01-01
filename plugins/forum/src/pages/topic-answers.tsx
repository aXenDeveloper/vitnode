import {
  answerOf,
  questionsFor,
  readAnswers,
  readQuestionForm,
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
  const form = readQuestionForm(config);
  if (!values || !form) return null;
  const { questions, template } = questionsFor(form, values);
  const rows = questions.flatMap(q => {
    const value = answerOf(values, q.id);
    if (!value || !validAnswer(q, value)) return [];
    return [
      <div className="grid min-w-0 gap-1" key={q.id}>
        <dt className="text-muted-foreground text-sm wrap-anywhere">
          {q.label}
        </dt>
        <dd className="wrap-anywhere whitespace-pre-wrap">
          {q.type === "checkbox" || q.type === "switch"
            ? t(value === "yes" ? "confirmed" : "off")
            : value}
        </dd>
      </div>,
    ];
  });
  if (!rows.length && !template) return null;

  return (
    <dl className="bg-muted/30 mb-4 grid min-w-0 gap-3 rounded-xl border p-4 sm:grid-cols-2">
      {template ? (
        <div className="col-span-full grid min-w-0 gap-1">
          <dt className="text-muted-foreground text-sm">{t("template")}</dt>
          <dd className="font-medium wrap-anywhere">{template.name}</dd>
        </div>
      ) : null}
      {rows}
    </dl>
  );
};
