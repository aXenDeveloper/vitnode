import { CheckCircleIcon } from "@phosphor-icons/react/ssr";
import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { EmptyMessage } from "@vitnode/core/components/ui/empty";
import {
  MostErrored,
  type MostErroredSource,
} from "@vitnode/core/components/ui/most-errored";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@vitnode/core/components/ui/toggle-group";
import { useState } from "react";

const source = (
  name: string,
  failed: number,
  total: number,
): MostErroredSource => ({ failed, id: name, name, total });

const WINDOWS = [
  {
    label: "24 hours",
    sources: [
      source("webhooks", 21, 310),
      source("mailer", 16, 184),
      source("uploads", 6, 92),
      source("backup", 2, 4),
    ],
  },
  {
    label: "1 hour",
    sources: [
      source("mailer", 6, 12),
      source("webhooks", 3, 15),
      source("search", 1, 8),
    ],
  },
  { label: "5 minutes", sources: [] },
];

const MostErroredWindowPreview = () => {
  const [selected, setSelected] = useState(WINDOWS[0]);

  return (
    <div className="not-prose flex min-h-80 w-full max-w-xl flex-col gap-3">
      <ToggleGroup
        aria-label="Time window"
        onValueChange={([label]) => {
          const next = WINDOWS.find(item => item.label === label);
          if (next) setSelected(next);
        }}
        value={[selected.label]}
      >
        {WINDOWS.map(({ label }) => (
          <ToggleGroupItem key={label} value={label}>
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {selected.sources.length ? (
        <MostErrored
          labels={{
            failed: "failed",
            of: total => `of ${total}`,
            total: total => `of ${total} runs`,
          }}
          limit={3}
          sources={selected.sources}
          title="Top 3 error sources"
        />
      ) : (
        <Card variant="secondary">
          <CardPanel>
            <EmptyMessage
              icon={<CheckCircleIcon aria-hidden weight="duotone" />}
              role="status"
            >
              No errors in the last 5 minutes
            </EmptyMessage>
          </CardPanel>
        </Card>
      )}
    </div>
  );
};

export default MostErroredWindowPreview;
