import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type {
  ApplySsoImportResult,
  CompleteSsoConnectionFailure,
  StartSsoConnectionFailure,
  StartSsoConnectionResult,
} from "./sso-connections-mutations";

type SsoFailure =
  | CompleteSsoConnectionFailure
  | Exclude<StartSsoConnectionFailure, "cancelled">
  | Extract<ApplySsoImportResult, { ok: false }>["failure"];

export const useSsoFailureToast = (providerName: string) => {
  const t = useTranslations("core.auth.settings.sso");
  const tErrors = useTranslations("core.global.errors");

  return (failure: SsoFailure): void => {
    if (failure === "server_error") {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });

      return;
    }

    toast.error(t(`errors.${failure}.title`, { provider: providerName }), {
      description: t(`errors.${failure}.desc`, { provider: providerName }),
    });
  };
};

export const useStartFailureToast = (providerName: string) => {
  const showFailure = useSsoFailureToast(providerName);

  return (result: StartSsoConnectionResult): void => {
    if (!result.ok && result.failure !== "cancelled") {
      showFailure(result.failure);
    }
  };
};
