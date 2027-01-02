import type { routeMiddlewareSchema } from "@vitnode/api/modules/middleware/middleware.schema";
import type { z } from "zod";

import { UserIcon, UserPlusIcon } from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { removeSpecialCharacters } from "@vitnode/api/lib/special-characters";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import {
  AutoForm,
  type ItemAutoFormComponentProps,
} from "@/components/form/auto-form";
import { AutoFormCheckbox } from "@/components/form/fields/checkbox";
import { AutoFormInput } from "@/components/form/fields/input";
import { InputGroupAddon } from "@/components/ui/input-group";
import { EmailInput } from "@/views/auth/auth-inputs";

import type { SignUpTermsDocument } from "./schema";

import { PasswordInput } from "../components/password-input";
import { type SignUpSubmit, useSignUpForm } from "./use-sign-up-form";

export type { SignUpSubmit };

const linkTo = (to: string) => (text: React.ReactNode) => (
  <Link className="text-primary underline-offset-4 hover:underline" to={to}>
    {text}
  </Link>
);

export const SignUpFormContent = ({
  captcha,
  isEmail,
  onSignUp,
  onTermsChanged,
  privacyHref,
  termsDocument,
  termsHref,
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
   * exact version and language are submitted with the account. Without them, or
   * a `termsHref` of your own, the form has no checkbox.
   */
  termsDocument?: null | SignUpTermsDocument;
  /** Your own Terms page, for a site that publishes none in the AdminCP. */
  termsHref?: string;
}) => {
  const t = useTranslations("core.auth.sign_up");
  const requiresTerms = !!termsDocument || termsHref !== undefined;
  const { formSchema, onSubmit } = useSignUpForm({
    onSignUp,
    onTermsChanged,
    requiresTerms,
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
            const hasUserCode = value.length >= 3;

            return (
              <div className="flex flex-col">
                <div className="flex flex-col gap-3">
                  <AutoFormInput
                    autoComplete="nickname"
                    field={field}
                    label={t("username.label")}
                    {...props}
                  >
                    <InputGroupAddon>
                      <UserIcon aria-hidden weight="duotone" />
                    </InputGroupAddon>
                  </AutoFormInput>
                </div>
                <div
                  className={cn(
                    "ease-fluid grid transition-[grid-template-rows,opacity] motion-reduce:transition-opacity",
                    hasUserCode
                      ? "grid-rows-[1fr] opacity-100 duration-200"
                      : "grid-rows-[0fr] opacity-0 duration-150",
                  )}
                  inert={!hasUserCode}
                >
                  <div className="min-h-0 overflow-hidden">
                    <p className="text-muted-foreground pt-3 text-sm wrap-anywhere">
                      {t.rich("username.your_user_code", {
                        code: () => (
                          <span className="text-foreground">
                            {removeSpecialCharacters(value)}
                          </span>
                        ),
                      })}
                    </p>
                  </div>
                </div>
              </div>
            );
          },
        },
        {
          id: "email",
          component: props => (
            <EmailInput label={t("email.label")} {...props} />
          ),
        },
        {
          id: "password",
          component: props => (
            <PasswordInput label={t("password.label")} {...props} />
          ),
        },
        ...(requiresTerms
          ? [
              {
                id: "terms" as const,
                component: (props: ItemAutoFormComponentProps) => (
                  <AutoFormCheckbox
                    {...props}
                    description={
                      termsDocument
                        ? t.rich(
                            privacyHref
                              ? "terms.desc_versioned_privacy"
                              : "terms.desc_versioned",
                            {
                              privacy: linkTo(privacyHref ?? "/privacy"),
                              terms: linkTo(termsHref ?? "/terms"),
                            },
                          )
                        : t.rich("terms.desc", {
                            link: linkTo(termsHref ?? "/terms"),
                          })
                    }
                    label={termsLabel}
                  />
                ),
              },
            ]
          : []),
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
        children: (
          <>
            <UserPlusIcon aria-hidden weight="duotone" />
            {t("submit")}
          </>
        ),
      }}
    />
  );
};
