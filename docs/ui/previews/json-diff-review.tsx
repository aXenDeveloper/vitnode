import { ArrowCounterClockwiseIcon, GearIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import { JsonDiff } from "@vitnode/core/components/ui/json-diff";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { Switch } from "@vitnode/core/components/ui/switch";
import { useId, useState } from "react";

const SAVED = { digest: { enabled: true, frequency: "weekly" }, signUp: true };

const JsonDiffReviewPreview = () => {
  const id = useId();
  const [draft, setDraft] = useState(SAVED);
  const { digest, signUp } = draft;

  return (
    <div className="not-prose flex w-full flex-col gap-4">
      <Card variant="secondary">
        <CardHeader>
          <CardIcon>
            <GearIcon aria-hidden weight="duotone" />
          </CardIcon>
          <CardTitle render={<h3 />}>Site settings</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldLabel htmlFor={`${id}-sign-up`}>Allow sign-ups</FieldLabel>
              <Switch
                checked={signUp}
                id={`${id}-sign-up`}
                onCheckedChange={checked =>
                  setDraft({ ...draft, signUp: checked })
                }
              />
            </Field>
            <Field orientation="horizontal">
              <FieldLabel htmlFor={`${id}-digest`}>
                Send email digest
              </FieldLabel>
              <Switch
                checked={digest.enabled}
                id={`${id}-digest`}
                onCheckedChange={enabled =>
                  setDraft({ ...draft, digest: { ...digest, enabled } })
                }
              />
            </Field>
            <Field orientation="horizontal">
              <FieldLabel htmlFor={`${id}-frequency`}>
                Digest frequency
              </FieldLabel>
              <NativeSelect
                id={`${id}-frequency`}
                onChange={event =>
                  setDraft({
                    ...draft,
                    digest: { ...digest, frequency: event.currentTarget.value },
                  })
                }
                value={digest.frequency}
              >
                <NativeSelectOption value="daily">Daily</NativeSelectOption>
                <NativeSelectOption value="weekly">Weekly</NativeSelectOption>
                <NativeSelectOption value="monthly">Monthly</NativeSelectOption>
              </NativeSelect>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button onClick={() => setDraft(SAVED)} size="sm" variant="outline">
            <ArrowCounterClockwiseIcon aria-hidden />
            Reset draft
          </Button>
        </CardFooter>
      </Card>
      <JsonDiff
        after={draft}
        before={SAVED}
        labels={{
          added: "is new.",
          after: "Draft",
          before: "Saved",
          changed: (before, after) => `was ${before} and is ${after} now.`,
          edited: "has a new value.",
          empty: "The draft matches the saved settings",
          missing: "Not here",
          more: count => `… ${count} more`,
          removed: "is gone.",
          retyped: (before, after) => `was ${before} and is ${after} now.`,
          title: count =>
            count === 1 ? "1 change" : `${count || "No"} changes`,
        }}
      />
    </div>
  );
};

export default JsonDiffReviewPreview;
