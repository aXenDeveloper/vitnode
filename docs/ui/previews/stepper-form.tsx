import {
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  PencilSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import {
  AutoForm,
  setFormFieldError,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormRadioGroup } from "@vitnode/core/components/form/fields/radio-group";
import { StepSwap } from "@vitnode/core/components/step-transition";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardFooter, CardPanel } from "@vitnode/core/components/ui/card";
import { InputGroupAddon } from "@vitnode/core/components/ui/input-group";
import { useState } from "react";
import { z } from "zod";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a workspace name.").default(""),
  slug: z
    .string()
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Use lowercase letters, numbers and single hyphens.",
    )
    .default(""),
  invite: z
    .email("Enter an email like sam@example.com.")
    .or(z.literal(""))
    .optional(),
  access: z.enum(["private", "public"]).default("private"),
});

const options = [
  {
    value: "private",
    label: "Invite only",
    description: "Only people you invite can join.",
  },
  {
    value: "public",
    label: "Open",
    description: "Anyone with the link can join.",
  },
];

export default function StepperFormExample() {
  const [created, setCreated] = useState("");
  return (
    <div className="not-prose w-full min-w-0">
      <StepSwap step={created ? "created" : "setup"}>
        {created ? (
          <Card variant="secondary">
            <CardPanel className="p-6">
              <div
                className="flex flex-col items-center gap-2 text-center"
                role="status"
              >
                <CheckCircleIcon
                  aria-hidden
                  className="text-success size-10"
                  weight="duotone"
                />
                <h3 className="text-lg font-semibold text-balance">
                  Workspace created
                </h3>
                <p className="text-muted-foreground leading-relaxed wrap-anywhere">
                  {created} is ready in this preview.
                </p>
              </div>
            </CardPanel>
            <CardFooter className="justify-center">
              <Button onClick={() => setCreated("")} variant="outline">
                <ArrowCounterClockwiseIcon aria-hidden />
                Start over
              </Button>
            </CardFooter>
          </Card>
        ) : (
          <AutoForm
            disableBeforeUnload
            fields={[
              {
                id: "name",
                component: props => (
                  <AutoFormInput
                    {...props}
                    label="Workspace name"
                    placeholder="Night Owls"
                  />
                ),
              },
              {
                id: "slug",
                component: props => (
                  <AutoFormInput
                    {...props}
                    autoCapitalize="none"
                    label="Workspace URL"
                    placeholder="night-owls"
                    spellCheck={false}
                  >
                    <InputGroupAddon>example.com/</InputGroupAddon>
                  </AutoFormInput>
                ),
              },
              {
                id: "invite",
                step: "team",
                component: props => (
                  <AutoFormInput
                    {...props}
                    label="Email address"
                    placeholder="sam@example.com"
                    type="email"
                  />
                ),
              },
              {
                id: "access",
                step: "access",
                component: props => (
                  <AutoFormRadioGroup
                    {...props}
                    label="Who can join?"
                    labels={options}
                    variant="blocks"
                  />
                ),
              },
            ]}
            formSchema={schema}
            onSubmit={(values, form) => {
              if (values.slug === "admin") {
                setFormFieldError(
                  form,
                  "slug",
                  "That URL is taken. Choose another one.",
                );
                return;
              }
              setCreated(values.name);
            }}
            steps={[
              {
                value: "workspace",
                label: "Workspace",
                heading: "Name your workspace",
                description: "Choose a name and a link for your team.",
              },
              {
                value: "team",
                label: "Team",
                heading: "Invite a teammate",
                description: "Leave the email blank to invite people later.",
              },
              {
                value: "access",
                label: "Access",
                heading: "Set workspace access",
              },
              {
                value: "review",
                label: "Review",
                heading: "Review your workspace",
                render: (values, edit) => (
                  <dl className="divide-y">
                    {[
                      {
                        step: "workspace",
                        label: "Workspace",
                        value: values.name?.trim(),
                      },
                      {
                        step: "workspace",
                        label: "URL",
                        value: `example.com/${values.slug}`,
                      },
                      {
                        step: "team",
                        label: "Invitation",
                        value: values.invite?.length
                          ? values.invite
                          : "No invitation",
                      },
                      {
                        step: "access",
                        label: "Access",
                        value: options.find(
                          option => option.value === values.access,
                        )?.label,
                      },
                    ].map(row => (
                      <div
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-2"
                        key={row.label}
                      >
                        <dt className="text-muted-foreground">{row.label}</dt>
                        <dd className="col-start-1 font-medium wrap-anywhere">
                          {row.value}
                        </dd>
                        <dd className="col-start-2 row-span-2 row-start-1">
                          <Button
                            aria-label={`Edit ${row.label.toLowerCase()}`}
                            onClick={() => edit(row.step)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            <PencilSimpleIcon aria-hidden weight="duotone" />
                            Edit
                          </Button>
                        </dd>
                      </div>
                    ))}
                  </dl>
                ),
              },
            ]}
            submitButtonProps={{
              children: (
                <>
                  <PlusIcon aria-hidden />
                  Create workspace
                </>
              ),
            }}
          />
        )}
      </StepSwap>
    </div>
  );
}
