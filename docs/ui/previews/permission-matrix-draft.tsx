import {
  ArrowCounterClockwiseIcon,
  FloppyDiskIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import { PermissionMatrix } from "@vitnode/core/components/ui/permission-matrix";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import React from "react";

const PERMISSIONS = [
  { key: "hide", label: "Hide comments" },
  { key: "move", label: "Move topics" },
  { key: "ban", label: "Suspend members" },
];

const PermissionMatrixDraftPreview = () => {
  const scopeId = React.useId();
  const [saved, setSaved] = React.useState<ReadonlySet<string>>(
    new Set(["hide"]),
  );
  const [draft, setDraft] = React.useState<ReadonlySet<string>>(
    new Set(["hide", "move"]),
  );
  const changes = PERMISSIONS.filter(
    ({ key }) => saved.has(key) !== draft.has(key),
  ).length;

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Community helpers</CardTitle>
      </CardHeader>
      <CardPanel className="wrap-normal">
        <PermissionMatrix
          columns={[
            { granted: saved, id: "saved", label: "Saved" },
            {
              granted: draft,
              id: "draft",
              label: "Draft",
              onChange: (key, checked) => {
                const next = new Set(draft);
                if (checked) next.add(key);
                else next.delete(key);
                setDraft(next);
              },
            },
          ]}
          label="Moderation"
          rows={PERMISSIONS.map(permission => ({
            ...permission,
            details:
              permission.key === "move" ? (
                <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
                  <label className="text-muted-foreground" htmlFor={scopeId}>
                    Applies to
                  </label>
                  <NativeSelect
                    defaultValue="help"
                    disabled={!draft.has("move")}
                    id={scopeId}
                    size="sm"
                  >
                    <NativeSelectOption value="all">
                      All forums
                    </NativeSelectOption>
                    <NativeSelectOption value="help">
                      Help and support
                    </NativeSelectOption>
                    <NativeSelectOption value="ideas">Ideas</NativeSelectOption>
                  </NativeSelect>
                </div>
              ) : null,
          }))}
        />
      </CardPanel>
      <CardFooter>
        <span className="whitespace-nowrap tabular-nums" role="status">
          <SlidingNumber value={changes} /> unsaved
        </span>
        <div className="ms-auto flex flex-wrap justify-end gap-2">
          <Button
            disabled={changes === 0}
            onClick={() => setDraft(saved)}
            size="sm"
            variant="ghost"
          >
            <ArrowCounterClockwiseIcon aria-hidden />
            Discard
          </Button>
          <Button
            disabled={changes === 0}
            onClick={() => setSaved(draft)}
            size="sm"
          >
            <FloppyDiskIcon aria-hidden weight="duotone" />
            Save changes
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
};

export default PermissionMatrixDraftPreview;
