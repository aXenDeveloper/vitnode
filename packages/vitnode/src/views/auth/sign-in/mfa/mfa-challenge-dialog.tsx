import { Dialog, DialogContent } from "@/components/ui/dialog";

import type { MfaChallenge, MfaCodeSubmit } from "./schema";

import { MfaCodeStep } from "./mfa-code-step";

/**
 * The second step of a sign-in that has no form to swap (SSO callback, link
 * and emailed confirmation), as a dialog. Closing it drops the challenge.
 */
export const MfaChallengeDialog = ({
  challenge,
  onCancel,
  onSubmit,
}: {
  challenge: MfaChallenge | null;
  onCancel: () => void;
  onSubmit: MfaCodeSubmit;
}) => (
  <Dialog
    onOpenChange={open => {
      if (!open) onCancel();
    }}
    open={challenge !== null}
  >
    <DialogContent className="sm:max-w-sm">
      {challenge ? (
        <MfaCodeStep
          challenge={challenge}
          inDialog
          onCancel={onCancel}
          onSubmit={onSubmit}
        />
      ) : null}
    </DialogContent>
  </Dialog>
);
