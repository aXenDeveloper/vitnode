import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import type {
  SignInFormError,
  SignInFormSchema,
  SignInFormValues,
  SignInMutationResult,
} from "./schema";

import { rememberEmail } from "../../remembered-email";
import { SignInPrefill } from "../sign-in-prefill";
import { createSignInFormSchema, signInFormOutcome } from "./schema";

export type SignInSubmit = (
  values: SignInFormValues,
) => Promise<SignInMutationResult>;

export const useSignInForm = ({ onSignIn }: { onSignIn: SignInSubmit }) => {
  const [failure, setFailure] = React.useState<{
    attempts: number;
    error: SignInFormError;
  }>({ attempts: 0, error: "" });
  const t = useTranslations("core.auth.sign_in");
  const tErrors = useTranslations("core.global.errors");
  const prefill = React.use(SignInPrefill);
  const formSchema = createSignInFormSchema(
    {
      invalidEmail: t("email.invalid"),
      passwordRequired: t("password.required"),
    },
    prefill,
  );

  const onSubmit: AutoFormOnSubmit<SignInFormSchema> = async values => {
    const outcome = signInFormOutcome(await onSignIn(values));

    if (outcome?.kind === "field") {
      if (outcome.error === "email_not_verified") rememberEmail(values.email);

      setFailure(current => ({
        attempts: current.attempts + 1,
        error: outcome.error,
      }));

      return;
    }

    setFailure({ attempts: 0, error: "" });

    if (!outcome) return;

    toast.error(tErrors("title"), {
      description: tErrors("internal_server_error"),
    });
  };

  return { ...failure, formSchema, onSubmit };
};
