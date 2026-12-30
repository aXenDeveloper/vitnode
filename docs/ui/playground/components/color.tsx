import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormColor } from "@vitnode/core/components/form/fields/color";
import { z } from "zod";

import { definePlayground } from "../shell";

interface Values extends Record<string, unknown> {
  allowRemoveColor: boolean;
  description: string;
  disabled: boolean;
  label: string;
  placeholder: string;
}

const formSchema = z.object({
  color: z.string().default("hsl(215, 81%, 52%)"),
});

export default definePlayground<Values>({
  initial: {
    allowRemoveColor: true,
    description: "Shown next to the category name in the forum list.",
    disabled: false,
    label: "Category color",
    placeholder: "",
  },
  controls: {
    label: { kind: "text" },
    description: { kind: "text" },
    placeholder: { kind: "text", placeholder: "Pick a color" },
    allowRemoveColor: { kind: "boolean" },
    disabled: { kind: "boolean" },
  },
  render: values => (
    <AutoForm
      className="w-80"
      disableBeforeUnload
      fields={[
        {
          id: "color",
          component: props => (
            <AutoFormColor
              {...props}
              allowRemoveColor={values.allowRemoveColor}
              description={values.description || undefined}
              disabled={values.disabled}
              label={values.label || undefined}
              placeholder={values.placeholder || undefined}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      layout={rendered => <>{rendered.color}</>}
    />
  ),
  code: values => ({
    name: "AutoFormColor",
    props: {
      "{...props}": true,
      label: values.label || undefined,
      description: values.description || undefined,
      placeholder: values.placeholder || undefined,
      allowRemoveColor: values.allowRemoveColor,
      disabled: values.disabled,
    },
  }),
});
