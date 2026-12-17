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

import type { SignUpTermsDocument } from "./schema";

import { PasswordInput } from "../components/password-input";
import { type SignUpSubmit, useSignUpForm } from "./use-sign-up-form";

export type { SignUpSubmit };

export const SignUpFormContent = ({
  captcha,
  isEmail,
  onSignUp,
  onTermsChanged,
  privacyHref,
  termsDocument,
  termsHref = "/terms",
}: {
  captcha: z.infer<typeof routeMiddlewareSchema>["captcha"];

  isEmail: boolean;
  onSignUp: SignUpSubmit;
  /** Called when the Terms changed after the form loaded. */
  onTermsChanged?: () => Promise<void> | void;
  /** Where the published Privacy Policy lives, when there is one. */
  privacyHref?: string;
  /**
   * The effective Terms of Service: their label is the checkbox's, and their
   * exact version and language are submitted with the account.
   */
  termsDocument?: null | SignUpTermsDocument;
  termsHref?: string;
}) => {
  const t = useTranslations("core.auth.sign_up");
  const { formSchema, onSubmit } = useSignUpForm({
    onSignUp,
    onTermsChanged,
    termsDocument,
  });

  // Announced Terms always carry a label; the built-in one covers sites
  // without published Terms.
  const termsLabel =
    termsDocument && termsDocument.acceptanceLabel !== ""
      ? termsDocument.acceptanceLabel
      : t("terms.label");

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
              <div className="flex flex-col gap-2">
                <AutoFormInput
                  autoCapitalize="none"
                  autoComplete="nickname"
                  autoCorrect="off"
                  field={field}
                  label={t("username.label")}
                  spellCheck={false}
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
              description={
                termsDocument
                  ? t.rich(
                      privacyHref
                        ? "terms.desc_versioned_privacy"
                        : "terms.desc_versioned",
                      {
                        privacy: text => (
                          <Link
                            className="text-primary underline-offset-4 hover:underline"
                            to={privacyHref ?? "/privacy"}
                          >
                            {text}
                          </Link>
                        ),
                        terms: text => (
                          <Link
                            className="text-primary underline-offset-4 hover:underline"
                            to={termsHref}
                          >
                            {text}
                          </Link>
                        ),
                      },
                    )
                  : t.rich("terms.desc", {
                      link: text => (
                        <Link
                          className="text-primary underline-offset-4 hover:underline"
                          to={termsHref}
                        >
                          {text}
                        </Link>
                      ),
                    })
              }
              label={termsLabel}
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
