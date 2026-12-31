import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import { Input } from "@vitnode/core/components/ui/input";
import React from "react";

import { definePlayground, PlaygroundSelect, unlessDefault } from "../shell";

const TYPES = {
  text: {
    autoComplete: "nickname",
    description: "Shown next to your posts.",
    error: "Pick a name between 3 and 32 characters.",
    id: "name",
    label: "Display name",
    placeholder: "Captain Hook",
  },
  email: {
    autoComplete: "email",
    description: "We only use it for notifications.",
    error: "Enter an email like name@example.com.",
    id: "email",
    label: "Email",
    placeholder: "captain@example.com",
  },
  password: {
    autoComplete: "current-password",
    description: "At least 8 characters.",
    error: "Use at least 8 characters.",
    id: "password",
    label: "Password",
    placeholder: "",
  },
  search: {
    autoComplete: "off",
    description: "Names, titles and tags.",
    error: "Type at least 2 characters.",
    id: "search",
    label: "Search the forum",
    placeholder: "Search threads…",
  },
  url: {
    autoComplete: "url",
    description: "Linked from your profile.",
    error: "Enter a link that starts with https://.",
    id: "website",
    label: "Website",
    placeholder: "https://example.com",
  },
  file: {
    autoComplete: undefined,
    description: "PNG or JPG, up to 2 MB.",
    error: "That file is larger than 2 MB. Choose a smaller one.",
    id: "avatar",
    label: "Avatar",
    placeholder: "",
  },
} as const;

type InputType = keyof typeof TYPES;

interface Values extends Record<string, unknown> {
  "aria-invalid": boolean;
  disabled: boolean;
  placeholder: string;
  type: InputType;
}

const InputPreview = ({ values }: { values: Values }) => {
  const id = React.useId();
  const sample = TYPES[values.type];
  const invalid = values["aria-invalid"];

  return (
    <Field
      className="w-sm"
      data-disabled={values.disabled}
      data-invalid={invalid}
    >
      <FieldLabel htmlFor={id}>{sample.label}</FieldLabel>
      <Input
        accept={values.type === "file" ? "image/*" : undefined}
        aria-describedby={`${id}-help`}
        aria-invalid={invalid || undefined}
        autoComplete={sample.autoComplete}
        disabled={values.disabled}
        id={id}
        placeholder={values.placeholder || undefined}
        type={values.type}
      />
      {invalid ? (
        <FieldError id={`${id}-help`}>{sample.error}</FieldError>
      ) : (
        <FieldDescription id={`${id}-help`}>
          {sample.description}
        </FieldDescription>
      )}
    </Field>
  );
};

export default definePlayground<Values>({
  initial: {
    "aria-invalid": false,
    disabled: false,
    placeholder: TYPES.text.placeholder,
    type: "text",
  },
  controls: {
    type: {
      kind: "custom",
      render: ({ id, set, values }) => (
        <PlaygroundSelect
          id={id}
          onChange={next => {
            const type = next as InputType;
            set({ placeholder: TYPES[type].placeholder, type });
          }}
          options={Object.keys(TYPES)}
          value={values.type}
        />
      ),
    },
    placeholder: {
      kind: "text",
      disabled: values => values.type === "file",
    },
    disabled: { kind: "boolean" },
    "aria-invalid": { kind: "boolean" },
  },
  render: values => <InputPreview values={values} />,
  code: values => {
    const sample = TYPES[values.type];
    const invalid = values["aria-invalid"];
    const helpId = `${sample.id}-${invalid ? "error" : "description"}`;

    return {
      name: "Field",
      props: { "data-disabled": values.disabled, "data-invalid": invalid },
      children: [
        {
          name: "FieldLabel",
          props: { htmlFor: sample.id },
          children: [sample.label],
        },
        {
          name: "Input",
          props: {
            accept: values.type === "file" ? "image/*" : undefined,
            "aria-describedby": helpId,
            "aria-invalid": invalid,
            autoComplete: sample.autoComplete,
            disabled: values.disabled,
            id: sample.id,
            placeholder:
              values.type === "file"
                ? undefined
                : values.placeholder || undefined,
            type: unlessDefault<string>(values.type, "text"),
          },
        },
        invalid
          ? {
              name: "FieldError",
              props: { id: helpId },
              children: [sample.error],
            }
          : {
              name: "FieldDescription",
              props: { id: helpId },
              children: [sample.description],
            },
      ],
    };
  },
});
