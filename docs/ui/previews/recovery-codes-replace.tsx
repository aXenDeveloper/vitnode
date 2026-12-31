import { ArrowsClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { RecoveryCodes } from "@vitnode/core/components/ui/recovery-codes";
import React from "react";
import { toast } from "sonner";

const SETS = [
  ["SAMPLE-A1", "SAMPLE-A2", "SAMPLE-A3", "SAMPLE-A4"],
  ["SAMPLE-B1", "SAMPLE-B2", "SAMPLE-B3", "SAMPLE-B4"],
];

const RecoveryCodesReplacePreview = () => {
  const [active, setActive] = React.useState(0);

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Recovery codes</CardTitle>
        <CardAction>
          <Button
            onClick={() => setActive(current => (current + 1) % SETS.length)}
            size="sm"
            variant="outline"
          >
            <ArrowsClockwiseIcon aria-hidden />
            Replace codes
          </Button>
        </CardAction>
      </CardHeader>
      <CardPanel className="p-4">
        <RecoveryCodes
          codes={SETS[active]}
          doneLabel="Confirm codes"
          listLabel="Sample recovery codes"
          onDone={() => {
            toast.info("Codes confirmed", {
              description: `Set ${active === 0 ? "A" : "B"}, in this preview only.`,
            });
          }}
          savedLabel="I saved this set of codes"
        />
      </CardPanel>
    </Card>
  );
};

export default RecoveryCodesReplacePreview;
