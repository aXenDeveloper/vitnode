import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ShieldCheckIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardFooter, CardPanel } from "@vitnode/core/components/ui/card";
import { TwoStepSetup } from "@vitnode/core/components/ui/two-step-setup";
import React from "react";
import { toast } from "sonner";

const CODES = [
  "SAMPLE-01",
  "SAMPLE-02",
  "SAMPLE-03",
  "SAMPLE-04",
  "SAMPLE-05",
  "SAMPLE-06",
];

const TwoStepSetupPreview = () => {
  const [step, setStep] = React.useState<1 | 2>(1);

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardPanel className="gap-6 p-4 *:border-b-0! sm:p-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <ShieldCheckIcon
            aria-hidden
            className="text-muted-foreground size-10"
            weight="duotone"
          />
          <h3 className="text-lg font-semibold text-balance">
            Protect your account
          </h3>
        </div>
        <TwoStepSetup
          completedLabel="Complete"
          label="Account protection"
          step={step}
          steps={["Connect app", "Save codes"]}
        >
          <div className="flex flex-col gap-3">
            <p className="text-muted-foreground leading-relaxed text-pretty">
              {step === 1
                ? "Add this setup key to your authenticator app."
                : "Keep these codes somewhere safe. Each one works once."}
            </p>
            {step === 1 ? (
              <code className="bg-muted text-foreground rounded-lg p-4 text-center font-mono text-sm">
                SAMPLE-SETUP-KEY
              </code>
            ) : (
              <ul className="bg-muted text-foreground grid grid-cols-2 place-items-center gap-3 rounded-lg p-4 font-mono text-sm">
                {CODES.map(code => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
            )}
          </div>
        </TwoStepSetup>
        <Button
          onClick={() => {
            if (step === 1) {
              setStep(2);
              return;
            }
            setStep(1);
            toast.info("Preview finished", {
              description: "No device was enrolled. You’re back at step 1.",
            });
          }}
        >
          <ActionSwapIcon value={String(step)}>
            {step === 1 ? (
              <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
            ) : (
              <CheckIcon aria-hidden />
            )}
          </ActionSwapIcon>
          <ActionSwapText value={String(step)}>
            {step === 1 ? "Continue to codes" : "Finish preview"}
          </ActionSwapText>
        </Button>
      </CardPanel>
      <CardFooter className="justify-between">
        <span>Sample values only</span>
        <Button
          disabled={step === 1}
          onClick={() => setStep(1)}
          size="sm"
          variant="ghost"
        >
          <ArrowLeftIcon aria-hidden className="rtl:rotate-180" />
          Back
        </Button>
      </CardFooter>
    </Card>
  );
};

export default TwoStepSetupPreview;
