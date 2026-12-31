import { Kbd } from "@vitnode/core/components/ui/kbd";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import React from "react";

const shortcuts = [
  { action: "Search", keys: ["mod", "K"] },
  { action: "Save draft", keys: ["mod", "S"] },
  { action: "Publish post", keys: ["mod", "enter"] },
  { action: "Preview post", keys: ["mod", "shift", "P"] },
  { action: "Close preview", keys: ["esc"] },
];

const KbdExample = () => {
  const [platform, setPlatform] = React.useState<"mac" | "other">("mac");

  return (
    <div className="not-prose flex w-full max-w-sm flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">Keyboard shortcuts</span>
        <ToggleGroup
          aria-label="Operating system"
          onValueChange={([next]) => {
            if (next === "mac" || next === "other") setPlatform(next);
          }}
          size="sm"
          value={[platform]}
        >
          <ToggleGroupItem value="mac">macOS</ToggleGroupItem>
          <ToggleGroupItem value="other">Windows</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <dl className="flex flex-col gap-3">
        {shortcuts.map(({ action, keys }) => (
          <div className="flex items-center justify-between gap-2" key={action}>
            <dt>{action}</dt>
            <dd>
              <Kbd keys={keys} platform={platform} size="md" />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

export default KbdExample;
