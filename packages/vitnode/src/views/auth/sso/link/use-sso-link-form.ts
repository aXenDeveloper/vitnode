import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import type {
  SSOLinkFormError,
  SSOLinkFormSchema,
  SSOLinkMutationResult,
  SSOLinkOffer,
  SSOLinkSubmitValues,
} from "./schema";

import { createSSOLinkFormSchema, ssoLinkFormOutcome } from "./schema";

export type SSOLinkSubmit = (
  values: SSOLinkSubmitValues,
) => Promise<SSOLinkMutationResult>;

export const useSSOLinkForm = ({
  offer,
  onLink,
}: {
  offer: SSOLinkOffer;
  onLink: SSOLinkSubmit;
}) => {
  const [failure, setFailure] = React.useState<{
    attempts: number;
    error: SSOLinkFormError;
  }>({ attempts: 0, error: "" });
  const t = useTranslations("core.auth.sso.link");
  const tErrors = useTranslations("core.global.errors");
  const formSchema = createSSOLinkFormSchema({
    passwordRequired: t("password.required"),
  });

  const onSubmit: AutoFormOnSubmit<SSOLinkFormSchema> = async ({
    password,
  }) => {
    const outcome = ssoLinkFormOutcome(
      await onLink({ password, token: offer.linkToken }),
    );

    if (outcome?.kind === "field") {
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
