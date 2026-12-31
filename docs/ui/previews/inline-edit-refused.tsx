import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { InlineEdit } from "@vitnode/core/components/ui/inline-edit";
import React from "react";

const TAKEN = ["Announcements", "Help"];
const SAVE_MS = 900;

const InlineEditRefusedPreview = () => {
  const [name, setName] = React.useState("Feature ideas");

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Forum name</CardTitle>
      </CardHeader>
      <CardContent>
        <InlineEdit
          label="Edit forum name"
          onSave={async next => {
            await new Promise(resolve => window.setTimeout(resolve, SAVE_MS));
            const taken = TAKEN.find(
              forum => forum.toLowerCase() === next.toLowerCase(),
            );
            if (taken) return `“${taken}” already exists. Choose another name.`;
            setName(next);

            return true;
          }}
          value={name}
        />
      </CardContent>
      <CardFooter>Names in use: {TAKEN.join(", ")}</CardFooter>
    </Card>
  );
};

export default InlineEditRefusedPreview;
