/**
 * The questions some forums ask in a new topic (AdminCP → Forum → Forums →
 * edit forum → Custom topic fields): shared fields, and templates with their
 * own. Between them they use every kind of field.
 */
import type { QuestionForm } from "../../../packages/api/src/content/containers/questions";

import { TEMPLATE_KEY } from "../../../packages/api/src/content/containers/questions";

export const INTRODUCTIONS_FORM: QuestionForm = {
  fields: [
    {
      id: "method",
      type: "choice",
      label: "Favourite brewing method",
      options: "Espresso, Pour-over, Cold brew, Other",
      required: false,
    },
  ],
  templates: [
    {
      id: "hello",
      name: "Introduce yourself",
      description: "Tell the community how you got into coffee.",
      fields: [
        {
          id: "beginner",
          type: "switch",
          label: "I’m new to home brewing",
          required: false,
        },
      ],
    },
    {
      id: "tour",
      name: "Show your setup",
      description: "Share the gear you use every day.",
      fields: [
        {
          id: "setup",
          type: "text",
          label: "Current setup",
          hint: "Include your grinder and brewer.",
          placeholder: "Hand grinder and V60",
          required: true,
        },
      ],
    },
  ],
};

export const GRINDERS_FORM: QuestionForm = {
  fields: [
    {
      id: "brew",
      type: "choice",
      label: "What do you brew?",
      options: "Espresso, Filter, Both",
      required: true,
    },
  ],
  templates: [
    {
      id: "buying",
      name: "Buying advice",
      description: "Get help choosing a grinder.",
      fields: [
        {
          id: "budget",
          type: "number",
          label: "Budget in euros",
          placeholder: "150",
          required: true,
        },
        {
          id: "used",
          type: "switch",
          label: "Second-hand is fine",
          required: false,
        },
      ],
    },
    {
      id: "problem",
      name: "Report a problem",
      description: "Something squeaks, jams or grinds unevenly.",
      fields: [
        {
          id: "model",
          type: "text",
          label: "Grinder",
          placeholder: "Brand and model",
          required: true,
        },
        {
          id: "since",
          type: "date",
          label: "When did it start?",
          required: false,
        },
        {
          id: "steps",
          type: "paragraph",
          label: "What have you tried?",
          hint: "Cleaning, new settings, other beans.",
          required: false,
        },
        {
          id: "unplugged",
          type: "checkbox",
          label: "I’ll unplug an electric grinder before I open it",
          required: true,
        },
      ],
    },
  ],
};

/** What a topic's author fills in: a template's `id`, then answers by field `id`. */
export interface DemoTopicForm {
  answers: Record<string, string>;
  /** Fills in a date field with the day this many days before the topic. */
  dates?: Record<string, number>;
  template: string;
}

/** The answers as the topic API takes them. */
export const demoTopicAnswers = (
  { answers, dates = {}, template }: DemoTopicForm,
  topicAt: Date,
): string =>
  JSON.stringify({
    [TEMPLATE_KEY]: template,
    ...answers,
    ...Object.fromEntries(
      Object.entries(dates).map(([id, daysBefore]) => [
        id,
        new Date(topicAt.getTime() - daysBefore * 24 * 60 * 60_000)
          .toISOString()
          .slice(0, 10),
      ]),
    ),
  });
