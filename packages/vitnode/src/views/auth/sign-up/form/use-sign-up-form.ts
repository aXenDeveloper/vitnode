import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { setFormFieldError } from "@/components/ui/form";

import type {
  SignUpFormSchema,
  SignUpFormValues,
  SignUpMutationResult,
  SignUpSubmitValues,
  SignUpTermsDocument,
} from "./schema";

import { useWrapperSignUp } from "../wrapper";
import { createSignUpFormSchema, signUpFormOutcome } from "./schema";

export type { SignUpSubmitValues };

export type SignUpSubmit = (
  values: SignUpSubmitValues,
) => Promise<SignUpMutationResult>;

export const useSignUpForm = ({
  onSignUp,
  onTermsChanged,
  requiresTerms,
  termsDocument,
}: {
  onSignUp: SignUpSubmit;
  /** The Terms changed after the form loaded: refetch them and ask again. */
  onTermsChanged?: () => Promise<void> | void;
  /** Whether the form shows the checkbox, which then has to be ticked. */
  requiresTerms: boolean;
  /** The effective Terms, whose exact version and language are submitted. */
  termsDocument?: null | SignUpTermsDocument;
}) => {
  const t = useTranslations("core.auth.sign_up");
  const tErrors = useTranslations("core.global.errors");
  const { setSendingEmail } = useWrapperSignUp();

  const formSchema = createSignUpFormSchema({
    fieldRequired: tErrors("field_required"),
    invalidEmail: t("email.invalid"),
    invalidPassword: t("password.invalid"),
    nameMaxLength: t("username.max_length"),
    nameMinLength: t("username.min_length"),
    termsRequired: requiresTerms ? t("terms.required") : undefined,
  });

  const onSubmit: AutoFormOnSubmit<SignUpFormSchema> = async (
    { terms, ...values }: SignUpFormValues,
    form,
    { captchaToken },
  ) => {
    const outcome = signUpFormOutcome(
      await onSignUp({
        ...values,
        captchaToken,
        ...(terms && termsDocument
          ? {
              terms: {
                accepted: true as const,
                languageCode: termsDocument.languageCode,
                version: termsDocument.version,
              },
            }
          : {}),
      }),
    );

    if (!outcome) return;

    if (outcome.kind === "terms_changed") {
      form.setFieldValue("terms", false);
      toast.warning(t("terms.changed_title"), {
        description: t("terms.changed_desc"),
      });
      await onTermsChanged?.();

      return;
    }

    if (outcome.kind === "confirmation") {
      setSendingEmail(outcome.email);

      return;
    }

    if (outcome.kind === "filtered") {
      setFormFieldError(form, outcome.field, t("username.filtered"));

      return;
    }

    if (outcome.kind === "field") {
      setFormFieldError(
        form,
        outcome.field,
        outcome.field === "email" ? t("email.exists") : t("username.exists"),
      );

      return;
    }

    toast.error(tErrors("title"), {
      description: tErrors("internal_server_error"),
    });
  };

  return { formSchema, onSubmit };
};
