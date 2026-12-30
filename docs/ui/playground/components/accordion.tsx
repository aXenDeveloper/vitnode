import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@vitnode/core/components/ui/accordion";

import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  disabled: boolean;
  hiddenUntilFound: boolean;
  multiple: boolean;
}

const FAQ = [
  {
    value: "register",
    question: "How do I create an account?",
    answer:
      "Select Sign up in the top bar, enter your email and pick a password. A confirmation link lands in your inbox within a minute.",
  },
  {
    value: "moderator",
    question: "Can I become a moderator?",
    answer:
      "Moderators are picked from active members. Post helpful replies for a while and the staff will reach out.",
  },
  {
    value: "delete",
    question: "How do I delete my account?",
    answer:
      "Go to Settings, then Account, then Delete account. Your posts stay, but your name is replaced with “Guest”.",
  },
];

const ANSWER_CLASS = "text-muted-foreground leading-relaxed text-pretty";

export default definePlayground<Values>({
  initial: {
    disabled: false,
    hiddenUntilFound: false,
    multiple: false,
  },
  controls: {
    multiple: { kind: "boolean" },
    disabled: { kind: "boolean" },
    hiddenUntilFound: { kind: "boolean" },
  },
  render: values => (
    <Accordion
      className="w-full max-w-md"
      defaultValue={["register"]}
      disabled={values.disabled}
      hiddenUntilFound={values.hiddenUntilFound}
      // The open items are uncontrolled: start over when the mode changes.
      key={`${values.multiple}-${values.hiddenUntilFound}`}
      multiple={values.multiple}
    >
      {FAQ.map(({ answer, question, value }) => (
        <AccordionItem key={value} value={value}>
          <AccordionTrigger>{question}</AccordionTrigger>
          <AccordionContent>
            <p className={ANSWER_CLASS}>{answer}</p>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  ),
  code: values => ({
    name: "Accordion",
    props: {
      defaultValue: { expression: "['register']" },
      multiple: values.multiple,
      disabled: values.disabled,
      hiddenUntilFound: values.hiddenUntilFound,
    },
    children: FAQ.map(({ answer, question, value }) => ({
      name: "AccordionItem",
      props: { value },
      children: [
        { name: "AccordionTrigger", children: [question] },
        {
          name: "AccordionContent",
          children: [
            {
              name: "p",
              props: { className: ANSWER_CLASS },
              children: [answer],
            },
          ],
        },
      ],
    })),
  }),
});
