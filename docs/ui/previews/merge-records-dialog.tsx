import {
  ArrowCounterClockwiseIcon,
  GitMergeIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import { MergeRecords } from "@vitnode/core/components/ui/merge-records";
import React from "react";
import { toast } from "sonner";

const MergeRecordsDialogPreview = () => {
  const [open, setOpen] = React.useState(false);
  const [merged, setMerged] = React.useState(false);

  if (merged) {
    return (
      <div className="not-prose flex w-full flex-col items-center gap-3 text-center text-sm leading-relaxed">
        <p role="status">“Help and support” now has 134 topics.</p>
        <Button onClick={() => setMerged(false)} size="sm" variant="outline">
          <ArrowCounterClockwiseIcon aria-hidden />
          Reset example
        </Button>
      </div>
    );
  }

  return (
    <div className="not-prose flex w-full justify-center">
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogTrigger
          render={
            <Button variant="outline">
              <GitMergeIcon aria-hidden weight="duotone" />
              Review merge
            </Button>
          }
        />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Merge “Support” into “Help and support”?</DialogTitle>
            <DialogDescription>
              Topics move to the forum you keep. The other forum is deleted.
            </DialogDescription>
          </DialogHeader>
          <MergeRecords
            fields={[
              {
                different: true,
                id: "topics",
                label: "Topics",
                source: 16,
                target: 118,
              },
              {
                different: true,
                id: "followers",
                label: "Followers",
                source: 9,
                target: 74,
              },
              {
                id: "access",
                label: "Who can post",
                source: "Members",
                target: "Members",
              },
            ]}
            source={{
              label: "Delete",
              name: "Support",
              notes: (
                <p className="bg-warn-soft text-foreground flex items-start gap-2 border-t px-3 py-2">
                  <WarningIcon
                    aria-hidden
                    className="text-warn mt-0.5 size-4 shrink-0"
                    weight="duotone"
                  />
                  Links to this forum stop working.
                </p>
              ),
            }}
            target={{ label: "Keep", name: "Help and support" }}
          />
          <DialogFooter>
            <DialogCancel />
            <Button
              onClick={() => {
                setOpen(false);
                setMerged(true);
                toast.success("Forums merged", {
                  description:
                    "“Support” is now part of “Help and support” in this preview.",
                });
              }}
            >
              <GitMergeIcon aria-hidden weight="duotone" />
              Merge forums
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MergeRecordsDialogPreview;
