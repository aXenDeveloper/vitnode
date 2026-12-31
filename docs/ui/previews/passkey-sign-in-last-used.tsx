import { Badge } from "@vitnode/core/components/ui/badge";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { PasskeySignIn } from "@vitnode/core/components/ui/passkey-sign-in";
import React from "react";
import { toast } from "sonner";

const PasskeySignInLastUsedPreview = () => {
  const badgeId = React.useId();

  return (
    <Card className="not-prose w-full max-w-sm" variant="secondary">
      <CardPanel className="overflow-visible p-4">
        <div className="relative">
          <PasskeySignIn
            aria-describedby={badgeId}
            isSupported
            label="Sign in with a passkey"
            onSignIn={async () => {
              toast.info("Passkey sign-in cancelled", {
                description: "This preview always ends here. Nothing was sent.",
              });
            }}
            unsupportedHint="Use your password on this device."
          />
          <Badge
            className="ring-card pointer-events-none absolute -end-2 -top-3 ring-2"
            id={badgeId}
          >
            Last used
          </Badge>
        </div>
      </CardPanel>
    </Card>
  );
};

export default PasskeySignInLastUsedPreview;
