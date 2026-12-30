import {
  ArrowCounterClockwiseIcon,
  CheckIcon,
  HardDrivesIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  StorageMeter,
  type StorageMeterLabels,
} from "@vitnode/core/components/ui/storage-meter";
import React from "react";

const GIB = 1024 ** 3;

const CATEGORIES = [
  { detail: "8,214 images", id: "images", label: "Post images", size: 34.2 },
  { detail: "312 videos", id: "videos", label: "Videos", size: 26.5 },
  { detail: "5,730 files", id: "files", label: "Attachments", size: 14.8 },
  {
    clearable: true,
    detail: "4 backups before March",
    id: "backups",
    label: "Old backups",
    size: 11.4,
  },
  { detail: "2,046 images", id: "avatars", label: "Avatars", size: 3.6 },
  {
    clearable: true,
    detail: "Deleted in the last 30 days",
    id: "trash",
    label: "Trash",
    size: 2.7,
  },
];

const labels: StorageMeterLabels = {
  almostFull: "Almost full",
  clear: {
    action: "Empty",
    actionFor: (category, size) => `Empty ${category}, ${size}`,
    done: "Emptied",
    freed: size => `${size} freed`,
  },
  free: size => <>{size} free</>,
  full: "Storage full",
  of: limit => `of ${limit}`,
  percentUsed: percent => <>{percent} used</>,
  used: "used",
};

const StorageMeterPreview = () => {
  const [managing, setManaging] = React.useState(false);
  const [cleared, setCleared] = React.useState<readonly string[]>([]);

  const categories = CATEGORIES.map(({ size, ...category }) => ({
    ...category,
    bytes: cleared.includes(category.id) ? 0 : size * GIB,
  }));

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardIcon>
          <HardDrivesIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle
          className="flex flex-wrap items-center gap-x-2"
          render={<h3 />}
        >
          Storage
          <Badge variant="secondary">Team plan</Badge>
        </CardTitle>
        <CardAction>
          <Button
            aria-expanded={managing}
            onClick={() => setManaging(current => !current)}
            size="sm"
            variant="outline"
          >
            <ActionSwapIcon value={managing ? "done" : "manage"}>
              {managing ? (
                <CheckIcon aria-hidden />
              ) : (
                <SlidersHorizontalIcon aria-hidden />
              )}
            </ActionSwapIcon>
            <ActionSwapText value={managing ? "done" : "manage"}>
              {managing ? "Done" : "Manage"}
            </ActionSwapText>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <StorageMeter
          categories={categories}
          hideLabel
          label="Storage"
          labels={labels}
          limitBytes={100 * GIB}
          managing={managing}
          onClear={id => setCleared(current => [...current, id])}
          usedBytes={categories.reduce((sum, { bytes }) => sum + bytes, 0)}
        />
      </CardContent>
      <CardFooter className="justify-between">
        Nothing is deleted in this preview.
        <Button
          disabled={cleared.length === 0}
          onClick={() => setCleared([])}
          size="sm"
          variant="ghost"
        >
          <ArrowCounterClockwiseIcon aria-hidden />
          Restore files
        </Button>
      </CardFooter>
    </Card>
  );
};

export default StorageMeterPreview;
