import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { UserHeaderContent } from "@/views/layouts/theme/header/user/user-header-content";
import { userHeaderState } from "@/views/layouts/theme/header/user/user-header-model";

import { useSignOutAction } from "../auth/actions";
import { useSessionQuery } from "../auth/session-query";
import { LanguageSwitcher } from "./language-switcher";

/** Signs the visitor out, with a toast when the API refuses. */
export const useHeaderSignOut = () => {
  const signOut = useSignOutAction();
  const tErrors = useTranslations("core.global.errors");

  return async () => {
    const result = await signOut();

    if (result.ok) return;

    toast.error(tErrors("title"), {
      description: tErrors("internal_server_error"),
    });
  };
};

export const UserHeader = () => {
  const { data, isError } = useSessionQuery();
  const onSignOut = useHeaderSignOut();

  return (
    <UserHeaderContent
      languageSwitcher={<LanguageSwitcher />}
      onSignOut={onSignOut}
      state={userHeaderState({ isError, session: data })}
    />
  );
};
