import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormNullableNumber } from "@vitnode/core/components/form/fields/nullable-number";
import { Switch } from "@vitnode/core/components/ui/switch";
import { toast } from "sonner";
import { z } from "zod";

import { definePlayground, PlaygroundText } from "../shell";

interface Values extends Record<string, unknown> {
  description: string;
  disabled: boolean;
  label: string;
  max: number;
  min: number;
  orLabel: string;
  placeholder: string;
  startsNull: boolean;
  step: number;
  toggleLabel: string;
  unitLabel: string;
}

const NullableNumberPreview = ({ values }: { values: Values }) => {
  const max = Math.max(values.max, values.min);
  const formSchema = z.object({
    max_members: z
      .number()
      .min(values.min)
      .max(max)
      .nullable()
      .default(
        values.startsNull ? null : Math.min(Math.max(10, values.min), max),
      ),
  });

  return (
    <AutoForm
      className="w-sm"
      fields={[
        {
          id: "max_members",
          component: props => (
            <AutoFormNullableNumber
              {...props}
              description={values.description || undefined}
              disabled={values.disabled}
              label={values.label || undefined}
              max={max}
              min={values.min}
              orLabel={values.orLabel || undefined}
              placeholder={values.placeholder || undefined}
              step={values.step > 0 ? values.step : undefined}
              toggleLabel={values.toggleLabel || "Unlimited"}
              unitLabel={values.unitLabel || undefined}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      onSubmit={submitted => {
        toast.success("Limit saved", {
          description: `Maximum members: ${submitted.max_members ?? "unlimited"}`,
        });
      }}
    />
  );
};

export default definePlayground<Values>({
  initial: {
    description: "",
    disabled: false,
    label: "Maximum members",
    max: 500,
    min: 1,
    orLabel: "",
    placeholder: "",
    startsNull: false,
    step: 1,
    toggleLabel: "Unlimited",
    unitLabel: "",
  },
  controls: {
    toggleLabel: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <div className="flex flex-col gap-3">
          <PlaygroundText
            id={id}
            onChange={toggleLabel => set({ toggleLabel })}
            value={values.toggleLabel}
          />
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={values.startsNull}
              onCheckedChange={startsNull => set({ startsNull })}
            />
            Checked at first (schema default{" "}
            <code className="text-xs">null</code>)
          </label>
        </div>
      ),
    },
    label: { kind: "text" },
    description: { kind: "text", placeholder: "Leave empty for no limit." },
    unitLabel: { kind: "text", placeholder: "members" },
    orLabel: { kind: "text", placeholder: "or" },
    placeholder: { kind: "text" },
    min: { kind: "number" },
    max: { kind: "number" },
    step: { kind: "number", min: 1 },
    disabled: { kind: "boolean" },
  },
  // The form reads its defaults once, so new values remount it.
  render: values => (
    <NullableNumberPreview key={JSON.stringify(values)} values={values} />
  ),
  code: values => ({
    name: "AutoFormNullableNumber",
    props: {
      "{...props}": true,
      label: values.label || undefined,
      description: values.description || undefined,
      disabled: values.disabled,
      max: values.max,
      min: values.min,
      orLabel: values.orLabel || undefined,
      placeholder: values.placeholder || undefined,
      step: values.step === 1 ? undefined : values.step,
      toggleLabel: values.toggleLabel || "Unlimited",
      unitLabel: values.unitLabel || undefined,
    },
  }),
});
