import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import type { MfaRotationStep } from "@/views/auth/sign-in/mfa/mfa-rotation-step";
import type {
  MfaChallenge,
  MfaRotation,
} from "@/views/auth/sign-in/mfa/schema";

import { StepSwap } from "@/components/step-transition";
import { MfaCodeStep } from "@/views/auth/sign-in/mfa/mfa-code-step";

import type { OnDeletionHold } from "./actions";

import { useLocale } from "../i18n/locale";
import { intlQueryOptions } from "../i18n/query";
import { RouteMessages } from "../i18n/route-messages";
import { useMfaRotationAction, useMfaSignInAction } from "./actions";
import { MFA_ROTATION_NAMESPACES } from "./namespaces";

/**
 * The second factor of a sign-in, for the login page, the AdminCP and SSO: a
 * code, and for an imported authenticator its replacement. Few members ever
 * need the latter, so its code and texts load on demand. The new secret lives
 * in this component's state only and is gone when it unmounts.
 */
export const MfaSignInStep = ({
  admin,
  challenge,
  onCancel,
  onDeletionHold,
  onSignedIn,
}: {
  admin?: boolean;
  challenge: MfaChallenge;
  /** Back to the first step of the sign-in. */
  onCancel: () => void;
  onDeletionHold?: OnDeletionHold;
  onSignedIn: () => Promise<void> | void;
}) => {
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [replacement, setReplacement] = React.useState<null | {
    rotation: MfaRotation;
    Step: typeof MfaRotationStep;
  }>(null);
  const submit = useMfaSignInAction({ admin, onDeletionHold, onSignedIn });
  const actions = useMfaRotationAction({
    admin,
    method: challenge.method,
    onDeletionHold,
    onSignedIn,
  });

  const showRotation = async (rotation: MfaRotation): Promise<boolean> => {
    try {
      const [{ MfaRotationStep: Step }] = await Promise.all([
        import("@/views/auth/sign-in/mfa/mfa-rotation-step"),
        queryClient.query({
          ...intlQueryOptions({ locale, namespaces: MFA_ROTATION_NAMESPACES }),
          staleTime: "static",
        }),
      ]);
      setReplacement({ rotation, Step });

      return true;
    } catch (error) {
      // oxlint-disable-next-line no-console
      console.error("[auth] the authenticator step failed to load", error);

      return false;
    }
  };

  return (
    <StepSwap step={replacement ? "rotation" : "code"}>
      {replacement ? (
        <RouteMessages namespaces={MFA_ROTATION_NAMESPACES}>
          <replacement.Step
            actions={actions}
            onCancel={onCancel}
            rotation={replacement.rotation}
          />
        </RouteMessages>
      ) : (
        <MfaCodeStep
          challenge={challenge}
          onCancel={onCancel}
          onRotationRequired={showRotation}
          onSubmit={submit}
        />
      )}
    </StepSwap>
  );
};
