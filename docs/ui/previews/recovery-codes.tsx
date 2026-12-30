import {
  ArrowCounterClockwiseIcon,
  KeyIcon,
  ShieldCheckIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardFooter, CardPanel } from "@vitnode/core/components/ui/card";
import {
  RecoveryCodeActions,
  RecoveryCodes,
} from "@vitnode/core/components/ui/recovery-codes";
import React from "react";

const SAMPLE_CODES = Array.from(
  { length: 8 },
  (_, index) => `SAMPLE-000${index + 1}`,
);

const RecoveryCodesPreview = () => {
  const [codes, setCodes] = React.useState<readonly string[]>(SAMPLE_CODES);

  if (!codes.length) {
    return (
      <Card className="not-prose w-full max-w-md" variant="secondary">
        <CardPanel
          className="items-center gap-3 p-6 text-center *:border-b-0!"
          role="status"
        >
          <ShieldCheckIcon
            aria-hidden
            className="text-muted-foreground size-10"
            weight="duotone"
          />
          <h3 className="text-lg font-semibold">Setup complete</h3>
          <p className="text-muted-foreground leading-relaxed text-pretty">
            The sample codes are gone from this preview.
          </p>
          <Button onClick={() => setCodes(SAMPLE_CODES)} variant="outline">
            <ArrowCounterClockwiseIcon aria-hidden />
            Show samples again
          </Button>
        </CardPanel>
      </Card>
    );
  }

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardPanel className="gap-6 p-4 *:border-b-0! sm:p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <KeyIcon
            aria-hidden
            className="text-muted-foreground size-10"
            weight="duotone"
          />
          <h3 className="text-lg font-semibold">Save your recovery codes</h3>
        </div>
        <RecoveryCodes
          codes={codes}
          description="Use a code to sign in if you lose your phone. Each one works once. These are samples and can’t recover an account."
          doneLabel="Finish setup"
          listLabel="Sample recovery codes"
          onDone={() => setCodes([])}
          savedLabel="I saved these codes somewhere safe"
        />
      </CardPanel>
      <CardFooter className="justify-center">
        <RecoveryCodeActions
          codes={codes}
          copyLabel="Copy codes"
          downloadLabel="Download codes"
        />
      </CardFooter>
    </Card>
  );
};

export default RecoveryCodesPreview;
