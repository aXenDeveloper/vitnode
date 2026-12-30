import { ArrowsLeftRightIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { MergeRecords } from "@vitnode/core/components/ui/merge-records";
import React from "react";

const ACCOUNTS = [
  {
    email: "ada.l@example.com",
    joined: "March 2, 2026",
    language: "Polish",
    name: "Ada L.",
    posts: 3,
    role: "Member",
  },
  {
    email: "ada@example.com",
    joined: "June 14, 2024",
    language: "English",
    name: "Ada Lovelace",
    posts: 412,
    role: "Member",
  },
] as const;

const FIELDS = [
  { id: "email", label: "Email" },
  { id: "language", label: "Language" },
  { id: "posts", label: "Posts" },
  { id: "joined", label: "Joined" },
  { id: "role", label: "Role" },
] as const;

const MergeRecordsPreview = () => {
  const [swapped, setSwapped] = React.useState(false);
  const source = ACCOUNTS[swapped ? 1 : 0];
  const target = ACCOUNTS[swapped ? 0 : 1];

  return (
    <div className="not-prose flex w-full flex-col items-center gap-4">
      <MergeRecords
        fields={FIELDS.map(field => ({
          different: source[field.id] !== target[field.id],
          id: field.id,
          label: field.label,
          source: source[field.id],
          target: target[field.id],
        }))}
        source={{ label: "Duplicate", name: source.name }}
        target={{ label: "Keep", name: target.name }}
      />
      <Button
        onClick={() => setSwapped(value => !value)}
        size="sm"
        variant="outline"
      >
        <ArrowsLeftRightIcon aria-hidden />
        Swap accounts
      </Button>
    </div>
  );
};

export default MergeRecordsPreview;
