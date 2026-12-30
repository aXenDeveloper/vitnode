import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@vitnode/core/components/ui/field";
import { Input } from "@vitnode/core/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupTextarea,
} from "@vitnode/core/components/ui/input-group";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import React from "react";

const FieldExample = () => {
  const id = React.useId();
  const [subject, setSubject] = React.useState("This week in the community");
  const [intro, setIntro] = React.useState(
    "Catch up on new topics and replies.",
  );
  const [limit, setLimit] = React.useState("14");
  const invalid = !/^(?:[1-9]|10)$/.test(limit);

  return (
    <FieldSet className="not-prose w-full max-w-md">
      <FieldLegend>Weekly digest</FieldLegend>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${id}-subject`} required>
            Subject
          </FieldLabel>
          <InputGroup>
            <InputGroupInput
              aria-describedby={`${id}-subject-count`}
              id={`${id}-subject`}
              maxLength={60}
              onChange={event => setSubject(event.target.value)}
              required
              value={subject}
            />
            <InputGroupAddon align="inline-end">
              <span className="text-xs tabular-nums" id={`${id}-subject-count`}>
                <SlidingNumber value={subject.length} />
                /60
              </span>
            </InputGroupAddon>
          </InputGroup>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-day`}>Delivery day</FieldLabel>
          <NativeSelect aria-describedby={`${id}-time`} id={`${id}-day`}>
            <NativeSelectOption>Monday</NativeSelectOption>
            <NativeSelectOption>Wednesday</NativeSelectOption>
            <NativeSelectOption>Friday</NativeSelectOption>
          </NativeSelect>
          <FieldDescription id={`${id}-time`}>
            Sent at 9 am in your time zone.
          </FieldDescription>
        </Field>
        <Field data-invalid={invalid}>
          <FieldLabel htmlFor={`${id}-limit`}>Topics per email</FieldLabel>
          <Input
            aria-describedby={invalid ? `${id}-error` : undefined}
            aria-invalid={invalid}
            id={`${id}-limit`}
            inputMode="numeric"
            onChange={event => setLimit(event.target.value)}
            value={limit}
          />
          <FieldError id={`${id}-error`}>
            {invalid ? "Enter a whole number from 1 to 10." : null}
          </FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-intro`} optional="Optional">
            Introduction
          </FieldLabel>
          <InputGroup>
            <InputGroupTextarea
              aria-describedby={`${id}-intro-count`}
              id={`${id}-intro`}
              maxLength={280}
              onChange={event => setIntro(event.target.value)}
              rows={2}
              value={intro}
            />
            <InputGroupAddon align="block-end" className="justify-end">
              <span className="text-xs tabular-nums" id={`${id}-intro-count`}>
                <SlidingNumber value={intro.length} />
                /280
              </span>
            </InputGroupAddon>
          </InputGroup>
        </Field>
      </FieldGroup>
    </FieldSet>
  );
};

export default FieldExample;
