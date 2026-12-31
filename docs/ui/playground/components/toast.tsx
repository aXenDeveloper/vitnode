import { BellRingingIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Switch } from "@vitnode/core/components/ui/switch";
import { toast } from "sonner";

import {
  definePlayground,
  type PlaygroundControl,
  PlaygroundText,
} from "../shell";

interface Values extends Record<string, unknown> {
  action: boolean;
  actionLabel: string;
  cancel: boolean;
  cancelLabel: string;
  description: string;
  duration: number;
  title: string;
  variant: "default" | "error" | "info" | "success" | "warning";
}

const DEFAULT_DURATION = 4000;

const quote = (text: string) =>
  `'${text.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;

const fire = (values: Values) => {
  const options = {
    description: values.description || undefined,
    duration: values.duration,
    action: values.action
      ? { label: values.actionLabel || "Undo", onClick: () => {} }
      : undefined,
    cancel: values.cancel
      ? { label: values.cancelLabel || "Dismiss", onClick: () => {} }
      : undefined,
  };
  const title = values.title || "Toast";

  if (values.variant === "default") toast(title, options);
  else toast[values.variant](title, options);
};

/** The `toast()` call for the current values, laid out as a multi-line handler. */
const callExpression = (values: Values) => {
  const fn = values.variant === "default" ? "toast" : `toast.${values.variant}`;
  const options = [
    values.description && `description: ${quote(values.description)}`,
    values.action &&
      `action: { label: ${quote(values.actionLabel || "Undo")}, onClick: () => {} }`,
    values.cancel &&
      `cancel: { label: ${quote(values.cancelLabel || "Dismiss")}, onClick: () => {} }`,
    values.duration !== DEFAULT_DURATION && `duration: ${values.duration}`,
  ].filter(Boolean);
  const title = quote(values.title || "Toast");

  if (!options.length) return `() => ${fn}(${title})`;

  // The code block indents only the first line of a prop, so the handler
  // carries its own indentation for the lines after it.
  return [
    "() =>",
    `    ${fn}(${title}, {`,
    ...options.map(option => `      ${option},`),
    "    })",
    "  ",
  ].join("\n");
};

const buttonControl = (
  flag: "action" | "cancel",
  label: "actionLabel" | "cancelLabel",
  placeholder: string,
): PlaygroundControl<Values> => ({
  kind: "custom",
  render: ({ id, set, values }) => (
    <div className="flex flex-wrap items-center gap-3">
      <Switch
        aria-label={`Show the ${flag} button`}
        checked={values[flag]}
        id={id}
        onCheckedChange={checked => set({ [flag]: checked })}
      />
      <PlaygroundText
        className="w-48"
        disabled={!values[flag]}
        id={`${id}-label`}
        onChange={text => set({ [label]: text })}
        placeholder={placeholder}
        value={values[label]}
      />
    </div>
  ),
});

export default definePlayground<Values>({
  initial: {
    action: false,
    actionLabel: "Undo",
    cancel: false,
    cancelLabel: "Dismiss",
    description: "Your reply is live in “Sign-in fails after reset”.",
    duration: DEFAULT_DURATION,
    title: "Post published",
    variant: "success",
  },
  controls: {
    variant: { kind: "select" },
    title: { kind: "text", placeholder: "Post published" },
    description: { kind: "text", placeholder: "Your reply is live." },
    action: buttonControl("action", "actionLabel", "Undo"),
    cancel: buttonControl("cancel", "cancelLabel", "Dismiss"),
    duration: { kind: "number", min: 1000, max: 20000, step: 1000 },
  },
  render: values => (
    <Button onClick={() => fire(values)} variant="outline">
      <BellRingingIcon aria-hidden weight="duotone" />
      Show toast
    </Button>
  ),
  code: values => ({
    name: "Button",
    props: {
      variant: "outline",
      onClick: { expression: callExpression(values) },
    },
    children: [
      {
        name: "BellRingingIcon",
        props: { "aria-hidden": true, weight: "duotone" },
      },
      "Show toast",
    ],
  }),
});
