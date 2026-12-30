import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { PasskeySignIn } from "@vitnode/core/components/ui/passkey-sign-in";

const PasskeySignInUnsupportedPreview = () => (
  <Card className="not-prose w-full max-w-sm" variant="secondary">
    <CardPanel className="p-4">
      <PasskeySignIn
        isSupported={false}
        label="Sign in with a passkey"
        onSignIn={async () => {}}
        unsupportedHint="This browser can’t use passkeys. Sign in with your email and password instead."
      />
    </CardPanel>
  </Card>
);

export default PasskeySignInUnsupportedPreview;
