import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type { z } from "zod";

import { Link } from "@tanstack/react-router";
import { removeSpecialCharacters } from "@vitnode/api/lib/special-characters";
import { MailIcon, UserIcon } from "lucide-react";
import { useTranslations } from "use-intl";

import {
  AutoForm,
  type ItemAutoFormComponentProps,
} from "@/components/form/auto-form";
import { AutoFormCheckbox } from "@/components/form/fields/checkbox";
import { AutoFormInput } from "@/components/form/fields/input";
import { InputGroupAddon } from "@/components/ui/input-group";

import { PasswordInput } from "../components/password-input";
import { type SignUpSubmit, useSignUpForm } from "./use-sign-up-form";

export type { SignUpSubmit };

export const SignUpFormContent = ({
  captcha,
  isEmail,
  onSignUp,
  termsHref = "/terms",
}: {
  captcha: z.infer<typeof routeMiddlewareSchema>["captcha"];

  isEmail: boolean;
  onSignUp: SignUpSubmit;
  termsHref?: string;
}) => {
  const t = useTranslations("core.auth.sign_up");
  const { formSchema, onSubmit } = useSignUpForm({ onSignUp });

  return (
    <AutoForm
      canSubmitWhenInvalid
      captcha={captcha}
      fields={[
        {
          id: "name",
          component: ({ field, ...props }) => {
            const value: string = field.value ?? "";

            return (
              <div className="space-y-2">
                <AutoFormInput
                  autoComplete="nickname"
                  field={field}
                  label={t("username.label")}
                  {...props}
                >
                  <InputGroupAddon>
                    <UserIcon />
                  </InputGroupAddon>
                </AutoFormInput>
                {value.length >= 3 && (
                  <div className="text-muted-foreground text-sm">
                    {t.rich("username.your_user_code", {
                      code: () => (
                        <span className="text-foreground">
                          {removeSpecialCharacters(value)}
                        </span>
                      ),
                    })}
                  </div>
                )}
              </div>
            );
          },
        },
        {
          id: "email",
          component: props => (
            <AutoFormInput
              autoComplete="email"
              inputMode="email"
              label={t("email.label")}
              {...props}
            >
              <InputGroupAddon>
                <MailIcon />
              </InputGroupAddon>
            </AutoFormInput>
          ),
        },
        {
          id: "password",
          component: props => (
            <PasswordInput label={t("password.label")} {...props} />
          ),
        },
        {
          id: "terms",
          component: props => (
            <AutoFormCheckbox
              {...props}
              description={t.rich("terms.desc", {
                link: text => (
                  <Link
                    className="text-primary underline-offset-4 hover:underline"
                    to={termsHref}
                  >
                    {text}
                  </Link>
                ),
              })}
              label={t("terms.label")}
            />
          ),
        },
        ...(isEmail
          ? [
              {
                id: "newsletter" as const,
                component: (props: ItemAutoFormComponentProps) => (
                  <AutoFormCheckbox
                    {...props}
                    description={t("newsletter.desc")}
                    label={t("newsletter.label")}
                  />
                ),
              },
            ]
          : []),
      ]}
      formSchema={formSchema}
      onSubmit={onSubmit}
      submitButtonProps={{
        className: "w-full",
        children: t("submit"),
      }}
    />
  );
};
