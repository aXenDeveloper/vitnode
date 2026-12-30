import {
  ArrowRightIcon,
  CrownSimpleIcon,
  UserSwitchIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardFooter, CardPanel } from "@vitnode/core/components/ui/card";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import {
  RadioGroup,
  RadioGroupItem,
} from "@vitnode/core/components/ui/radio-group";
import { TwoStepSetup } from "@vitnode/core/components/ui/two-step-setup";
import React from "react";
import { toast } from "sonner";

const MEMBERS = [
  { id: "maya", name: "Maya Chen", role: "Administrator" },
  { id: "noah", name: "Noah Patel", role: "Moderator" },
];

const TwoStepSetupDialogPreview = () => {
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<1 | 2>(1);
  const [memberId, setMemberId] = React.useState("");
  const member = MEMBERS.find(({ id }) => id === memberId);

  return (
    <Dialog
      onOpenChange={next => {
        setOpen(next);
        if (next) {
          setStep(1);
          setMemberId("");
        }
      }}
      open={open}
    >
      <DialogTrigger
        render={
          <Button className="not-prose" variant="outline">
            <UserSwitchIcon aria-hidden weight="duotone" />
            Transfer group
          </Button>
        }
      />
      <DialogContent framed>
        <Card variant="secondary">
          <CardPanel className="gap-6 p-4 *:border-b-0! sm:p-6">
            <div className="flex flex-col items-center gap-2 text-center">
              <CrownSimpleIcon
                aria-hidden
                className="text-muted-foreground size-10"
                weight="duotone"
              />
              <DialogTitle>Transfer Weekend Hikers</DialogTitle>
              <DialogDescription>
                The new owner can edit the group and remove members.
              </DialogDescription>
            </div>
            <TwoStepSetup
              completedLabel="Complete"
              label="Transfer progress"
              step={step}
              steps={["Choose an owner", "Review transfer"]}
            >
              {step === 1 ? (
                <RadioGroup
                  aria-label="New owner"
                  className="gap-0"
                  onValueChange={value => setMemberId(String(value))}
                  value={memberId}
                >
                  {MEMBERS.map(({ id, name, role }) => (
                    <label
                      className="flex min-h-14 cursor-pointer items-center gap-3"
                      key={id}
                    >
                      <RadioGroupItem value={id} />
                      <span className="flex flex-col">
                        <span className="font-medium">{name}</span>
                        <span className="text-muted-foreground">{role}</span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              ) : (
                <p className="text-center leading-relaxed text-pretty">
                  <strong>{member?.name}</strong> becomes the owner. You stay in
                  the group as a member.
                </p>
              )}
            </TwoStepSetup>
            <Button
              disabled={!member}
              onClick={() => {
                if (step === 1) {
                  setStep(2);
                  return;
                }
                setOpen(false);
                toast.info("Preview finished", {
                  description: `${member?.name} would now own Weekend Hikers. Nothing was changed.`,
                });
              }}
            >
              <ActionSwapIcon value={String(step)}>
                {step === 1 ? (
                  <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
                ) : (
                  <UserSwitchIcon aria-hidden weight="duotone" />
                )}
              </ActionSwapIcon>
              <ActionSwapText value={String(step)}>
                {step === 1 ? "Review transfer" : "Transfer group"}
              </ActionSwapText>
            </Button>
          </CardPanel>
          <CardFooter className="justify-center">
            <DialogCancel />
          </CardFooter>
        </Card>
      </DialogContent>
    </Dialog>
  );
};

export default TwoStepSetupDialogPreview;
