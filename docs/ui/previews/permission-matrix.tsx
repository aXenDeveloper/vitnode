import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardAction,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { PermissionMatrix } from "@vitnode/core/components/ui/permission-matrix";
import React from "react";

const ROWS = [
  { key: "read", label: "Read articles" },
  { key: "edit", label: "Edit articles" },
  {
    description: "Requires Edit articles",
    key: "publish",
    label: "Publish articles",
  },
  { key: "delete", label: "Delete articles" },
];

const GUEST = new Set(["read"]);
const INITIAL = new Set(["read", "edit"]);

const PermissionMatrixPreview = () => {
  const [granted, setGranted] = React.useState<ReadonlySet<string>>(INITIAL);
  const locked = new Set(granted.has("edit") ? ["read"] : ["read", "publish"]);

  const change = (key: string, checked: boolean) => {
    const next = new Set(granted);
    if (checked) next.add(key);
    else next.delete(key);
    if (!next.has("edit")) next.delete("publish");
    setGranted(next);
  };

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Role permissions</CardTitle>
        <CardAction>
          <Button
            onClick={() => setGranted(INITIAL)}
            size="sm"
            variant="outline"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            Reset
          </Button>
        </CardAction>
      </CardHeader>
      <CardPanel className="wrap-normal">
        <PermissionMatrix
          columns={[
            { granted: GUEST, id: "guest", label: "Guest" },
            {
              granted,
              id: "moderator",
              label: "Moderator",
              locked,
              onChange: change,
            },
          ]}
          label="Articles"
          rows={ROWS}
        />
      </CardPanel>
    </Card>
  );
};

export default PermissionMatrixPreview;
