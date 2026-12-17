import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import type { RecoveryLink } from "../recovery-link";
import type {
  ChangePasswordFormSchema,
  ChangePasswordMutationResult,
  ChangePasswordSubmitValues,
} from "./schema";

import { createChangePasswordFormSchema } from "./schema";

export type { ChangePasswordSubmitValues };

export type ChangePasswordSubmit = (
  values: ChangePasswordSubmitValues,
) => Promise<ChangePasswordMutationResult>;

export const useChangePasswordForm = ({
  link,
  onChanged,
  onChangePassword,
  onInvalidLink,
}: {
  link: RecoveryLink;
  onChanged: () => void;
  onChangePassword: ChangePasswordSubmit;
  onInvalidLink: () => void;
}) => {
  const t = useTranslations("core.auth.change_password");
  const tSignUp = useTranslations("core.auth.sign_up");
  const tErrors = useTranslations("core.global.errors");

  const formSchema = createChangePasswordFormSchema({
    fieldRequired: tErrors("field_required"),
    invalidPassword: tSignUp("password.invalid"),
  });

  const onSubmit: AutoFormOnSubmit<ChangePasswordFormSchema> = async ({
    password,
  }) => {
    const result = await onChangePassword({ ...link, password });
    if (result?.message === "invalid_token") {
      onInvalidLink();

      return;
    }

    if (result?.message) {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    toast.success(t("success.title"), { description: t("success.desc") });
    onChanged();
  };

  return { formSchema, onSubmit };
};
