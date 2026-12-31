import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { RecoveryCodes } from "@vitnode/core/components/ui/recovery-codes";
import React from "react";
import { toast } from "sonner";

const CODES = ["SAMPLE-01", "SAMPLE-02", "SAMPLE-03", "SAMPLE-04"];

const RecoveryCodesLeavingPreview = () => {
  const [isLeaving, setIsLeaving] = React.useState(false);

  React.useEffect(() => {
    if (!isLeaving) return;
    const timer = setTimeout(() => {
      setIsLeaving(false);
      toast.info("Ready to leave", {
        description: "A real screen would open the next page now.",
      });
    }, 2000);

    return () => clearTimeout(timer);
  }, [isLeaving]);

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardPanel className="p-4">
        <RecoveryCodes
          codes={CODES}
          doneLabel="Continue to your account"
          isLeaving={isLeaving}
          listLabel="Sample recovery codes"
          onDone={() => setIsLeaving(true)}
          savedLabel="I saved these codes"
        />
      </CardPanel>
    </Card>
  );
};

export default RecoveryCodesLeavingPreview;
