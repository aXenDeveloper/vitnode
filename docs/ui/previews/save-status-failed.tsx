import { WifiSlashIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
} from "@vitnode/core/components/ui/card";
import { SaveStatus } from "@vitnode/core/components/ui/save-status";
import React from "react";

const LABELS = {
  failed: "Settings not saved",
  saved: "Settings saved",
  saving: "Saving…",
};

const SaveStatusFailedPreview = () => {
  const [state, setState] = React.useState<keyof typeof LABELS>("failed");

  React.useEffect(() => {
    if (state !== "saving") return;
    const timer = window.setTimeout(() => setState("saved"), 1100);

    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardContent>
        <SaveStatus
          labels={LABELS}
          onRetry={() => setState("saving")}
          state={state}
        />
      </CardContent>
      <CardFooter>
        <Button
          disabled={state !== "saved"}
          onClick={() => setState("failed")}
          size="sm"
          variant="ghost"
        >
          <WifiSlashIcon aria-hidden weight="duotone" />
          Fail again
        </Button>
      </CardFooter>
    </Card>
  );
};

export default SaveStatusFailedPreview;
