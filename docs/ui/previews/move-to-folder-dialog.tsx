import { FileTextIcon, FolderOpenIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@vitnode/core/components/ui/item";
import { MoveToFolder } from "@vitnode/core/components/ui/move-to-folder";
import React from "react";

const FOLDERS = [
  { id: "brand", name: "Brand" },
  { id: "logos", name: "Logos", parentId: "brand" },
  { id: "photos", name: "Photos", parentId: "brand" },
  { id: "events", name: "Events" },
  { id: "meetup", name: "Spring meetup", parentId: "events" },
  { id: "workshops", name: "Workshops", parentId: "events" },
  { id: "handouts", name: "Handouts", parentId: "workshops" },
  { id: "recordings", name: "Recordings", parentId: "workshops" },
  { id: "invoices", name: "Invoices" },
  { id: "archive", name: "Archive", path: ["Invoices", "2025"] },
];

const MoveToFolderDialogPreview = () => {
  const [open, setOpen] = React.useState(false);
  const [current, setCurrent] = React.useState("handouts");
  const [destination, setDestination] = React.useState("");
  const folder = FOLDERS.find(({ id }) => id === current);

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardPanel className="@container">
        <Item>
          <ItemMedia aria-hidden className="@max-xs:hidden" variant="tile">
            <FileTextIcon aria-hidden weight="duotone" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>schedule.pdf</ItemTitle>
            <ItemDescription>In {folder?.name}</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Dialog
              onOpenChange={next => {
                setOpen(next);
                if (next) setDestination("");
              }}
              open={open}
            >
              <DialogTrigger
                render={
                  <Button size="sm" variant="outline">
                    <FolderOpenIcon aria-hidden weight="duotone" />
                    Move file
                  </Button>
                }
              />
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Move schedule.pdf</DialogTitle>
                  <DialogDescription>
                    Links to the file keep working after the move.
                  </DialogDescription>
                </DialogHeader>
                <form
                  className="flex min-w-0 flex-col gap-4"
                  onSubmit={event => {
                    event.preventDefault();
                    if (!destination) return;
                    setCurrent(destination);
                    setOpen(false);
                  }}
                >
                  <MoveToFolder
                    currentId={current}
                    folders={FOLDERS}
                    labels={{
                      current: "Current",
                      empty: "No folders match your search.",
                      legend: "Destination",
                      search: "Search folders",
                    }}
                    onValueChange={setDestination}
                    value={destination}
                  />
                  <DialogFooter>
                    <DialogClose
                      render={
                        <Button type="button" variant="ghost">
                          Cancel
                        </Button>
                      }
                    />
                    <Button disabled={!destination} type="submit">
                      <FolderOpenIcon aria-hidden weight="duotone" />
                      Move file
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </ItemActions>
        </Item>
      </CardPanel>
    </Card>
  );
};

export default MoveToFolderDialogPreview;
