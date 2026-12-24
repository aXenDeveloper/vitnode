import { useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";

import { Card, CardPanel } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AuthCardSkeleton,
  AuthFieldSkeleton,
  AuthFrame,
} from "@/views/auth/auth-card";
import { SignInFormSkeleton } from "@/views/auth/sign-in/form/sign-in-form-skeleton";
import { SignUpFormSkeleton } from "@/views/auth/sign-up/form/sign-up-form-skeleton";
import { SSOButtonsSkeleton } from "@/views/auth/sso/buttons/sso-buttons-skeleton";

import {
  authMethodsOf,
  middlewareConfigQueryOptions,
} from "./middleware-config";
import { normalizeVerifyEmailSearch, verifyEmailMode } from "./verify-email";

const DEFAULT_SSO_COUNT = 2;

const useCachedConfig = () => {
  const data = useQueryClient().getQueryData(
    middlewareConfigQueryOptions().queryKey,
  );

  return data?.isKnown ? data : undefined;
};

export const AdminSignInPendingSkeleton = () => {
  const config = useCachedConfig();

  return (
    <AuthCardSkeleton
      alternatives={
        config?.passkeys ? <Skeleton className="h-9 w-full" /> : undefined
      }
      form={<SignInFormSkeleton />}
      standalone
    />
  );
};

export const LoginPendingSkeleton = () => {
  const config = useCachedConfig();
  const methods = config ? authMethodsOf(config) : undefined;
  const ssoCount = methods ? methods.sso.length : DEFAULT_SSO_COUNT;
  const hasPasskey = methods?.passkey ?? false;
  const hasAlternatives = ssoCount > 0 || hasPasskey;

  return (
    <AuthCardSkeleton
      alternatives={
        hasAlternatives ? (
          <>
            {ssoCount > 0 ? <SSOButtonsSkeleton count={ssoCount} /> : null}
            {hasPasskey ? <Skeleton className="h-9 w-full" /> : null}
          </>
        ) : undefined
      }
      form={
        (methods?.password ?? true) ? (
          <SignInFormSkeleton
            withResetPassword={methods?.resetPassword ?? true}
          />
        ) : undefined
      }
    />
  );
};

export const SsoPendingSkeleton = () => (
  <AuthFrame>
    <Card aria-busy="true" data-slot="route-pending" variant="secondary">
      <CardPanel>
        <div className="flex flex-col items-center gap-3 p-4 sm:p-7">
          <Skeleton className="size-10" />
          <Skeleton className="h-7 w-48 max-w-full" />
          <Skeleton className="h-1 w-32" />
        </div>
      </CardPanel>
    </Card>
  </AuthFrame>
);

export const TwoFactorSetupPendingSkeleton = () => (
  <AuthCardSkeleton
    form={
      <>
        <div className="flex flex-col gap-4">
          {["app", "scan", "codes"].map(step => (
            <div className="flex gap-3" key={step}>
              <Skeleton className="size-9 shrink-0" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-full" />
              </div>
            </div>
          ))}
        </div>
        <AuthFieldSkeleton labelClassName="w-32" />
        <Skeleton className="h-9 w-full" />
      </>
    }
    standalone
  />
);

export const PasswordResetPendingSkeleton = () => (
  <AuthCardSkeleton
    form={
      <div className="flex flex-col gap-8">
        <AuthFieldSkeleton />
        <Skeleton className="h-9 w-full" />
      </div>
    }
  />
);

export const VerifyEmailPendingSkeleton = () => {
  const confirm = useRouterState({
    select: state =>
      verifyEmailMode(
        normalizeVerifyEmailSearch(
          state.location.search as Record<string, unknown>,
        ),
      ).mode === "confirm",
  });

  return confirm ? (
    <AuthCardSkeleton form={<Skeleton className="h-9 w-full" />} />
  ) : (
    <PasswordResetPendingSkeleton />
  );
};

export const RegisterPendingSkeleton = () => {
  const config = useCachedConfig();
  const methods = config ? authMethodsOf(config) : undefined;
  const ssoCount = methods ? methods.sso.length : DEFAULT_SSO_COUNT;

  return (
    <AuthCardSkeleton
      alternatives={
        ssoCount > 0 ? <SSOButtonsSkeleton count={ssoCount} /> : undefined
      }
      form={
        (methods?.password ?? true) ? (
          <SignUpFormSkeleton withNewsletter={config?.isEmail ?? true} />
        ) : undefined
      }
    />
  );
};
