import { AvatarStack } from "@vitnode/core/components/ui/avatar-stack";
import { cn } from "cn";
import React from "react";

const REVIEWERS = [
  {
    avatarColor: "0f766e",
    id: 1,
    name: "Maya Chen",
    nameCode: "maya-chen",
    note: "Approved the introduction and the screenshots.",
  },
  {
    avatarColor: "b45309",
    id: 2,
    name: "Noah Patel",
    nameCode: "noah-patel",
    note: "Asked for a shorter section about backups.",
  },
  {
    avatarColor: "1d4ed8",
    id: 3,
    name: "Lena Fischer",
    nameCode: "lena-fischer",
    note: "Hasn’t opened the draft yet.",
  },
];

const AvatarStackSelectPreview = () => {
  const [selectedId, setSelectedId] = React.useState<number | string>(1);
  const reviewer = REVIEWERS.find(item => item.id === selectedId);

  return (
    <div className="not-prose flex w-full flex-col gap-3">
      <AvatarStack
        overflowLabel={count => `${count} more reviewers`}
        renderMember={(user, avatar) => (
          <button
            aria-label={`Show the review by ${user.name}`}
            aria-pressed={user.id === selectedId}
            className={cn(
              "focus-visible:outline-ring flex cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 pointer-coarse:size-11",
              user.id === selectedId &&
                "*:outline-foreground relative z-10 *:outline-2 *:outline-offset-2",
            )}
            onClick={() => setSelectedId(user.id)}
            type="button"
          >
            {avatar}
          </button>
        )}
        slots={REVIEWERS.length}
        users={REVIEWERS}
      />
      <div
        aria-live="polite"
        className="bg-card text-card-foreground flex flex-col gap-1 rounded-xl border p-4 text-sm leading-relaxed"
      >
        <p className="font-medium">{reviewer?.name}</p>
        <p className="text-muted-foreground">{reviewer?.note}</p>
      </div>
    </div>
  );
};

export default AvatarStackSelectPreview;
