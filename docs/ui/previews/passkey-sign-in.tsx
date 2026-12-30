import { SignInIcon } from "@phosphor-icons/react/ssr";
import { Card, CardFooter, CardPanel } from "@vitnode/core/components/ui/card";
import { PasskeySignIn } from "@vitnode/core/components/ui/passkey-sign-in";
import React from "react";

const PasskeySignInPreview = () => {
  const [message, setMessage] = React.useState("This preview sends nothing.");
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  React.useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Card className="not-prose w-full max-w-sm" variant="secondary">
      <CardPanel className="gap-6 p-4 *:border-b-0! sm:p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <SignInIcon
            aria-hidden
            className="text-muted-foreground size-10"
            weight="duotone"
          />
          <h3 className="text-lg font-semibold">Welcome back</h3>
          <p className="text-muted-foreground leading-relaxed text-pretty">
            Use your fingerprint, face or screen lock.
          </p>
        </div>
        <PasskeySignIn
          isSupported
          label="Try the passkey button"
          onSignIn={async () => {
            setMessage("Waiting for a sample response…");
            await new Promise<void>(resolve => {
              timer.current = setTimeout(resolve, 1500);
            });
            setMessage("Preview only. No sign-in request was sent.");
          }}
          unsupportedHint="Use your password on this device."
        />
      </CardPanel>
      <CardFooter className="min-h-9 justify-center text-center" role="status">
        {message}
      </CardFooter>
    </Card>
  );
};

export default PasskeySignInPreview;
