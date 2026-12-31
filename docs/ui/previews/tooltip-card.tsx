import {
  TooltipGroup,
  TooltipGroupTrigger,
} from "@vitnode/core/components/ui/tooltip";

const days = [
  { count: 4, label: "Mon" },
  { count: 7, label: "Tue" },
  { count: 3, label: "Wed" },
  { count: 9, label: "Thu" },
  { count: 6, label: "Fri" },
];

export default function TooltipCardExample() {
  return (
    <TooltipGroup variant="card">
      <div
        aria-label="Sign-ups this week"
        className="not-prose flex h-32 items-end gap-2"
        role="group"
      >
        {days.map(({ count, label }) => (
          <TooltipGroupTrigger
            aria-label={`${label}: ${count} sign-ups`}
            className="bg-primary/80 hover:bg-primary focus-visible:ring-ring w-8 rounded-sm outline-none focus-visible:ring-2"
            content={
              <span className="flex min-w-28 flex-col gap-1 py-0.5">
                <span className="font-medium">{label}</span>
                <span className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Sign-ups</span>
                  <span className="font-medium tabular-nums">{count}</span>
                </span>
              </span>
            }
            delay={0}
            key={label}
            style={{ height: `${(count / 9) * 100}%` }}
          />
        ))}
      </div>
    </TooltipGroup>
  );
}
