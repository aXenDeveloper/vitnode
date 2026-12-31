import { FolderOpenIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { MoveToFolder } from "@vitnode/core/components/ui/move-to-folder";
import React from "react";

const FORUMS = [
  { id: "announcements", name: "Announcements" },
  { id: "product", name: "Product" },
  { id: "general", name: "General", parentId: "product" },
  { id: "ideas", name: "Ideas", parentId: "product" },
  { id: "support", name: "Support" },
  { id: "questions", name: "Questions", parentId: "support" },
  { id: "plugins", name: "Plugins", parentId: "support" },
  { id: "themes", name: "Themes", parentId: "plugins" },
  { id: "integrations", name: "Integrations", parentId: "plugins" },
  { disabled: true, id: "staff", name: "Staff area" },
  { id: "reports", name: "Reports", parentId: "staff" },
];

const MoveToFolderPreview = () => {
  const [current, setCurrent] = React.useState("general");
  const [destination, setDestination] = React.useState("");
  const forum = FORUMS.find(({ id }) => id === current);

  return (
    <Card
      className="not-prose w-full max-w-md"
      render={
        <form
          onSubmit={event => {
            event.preventDefault();
            if (!destination) return;
            setCurrent(destination);
            setDestination("");
          }}
        />
      }
      variant="secondary"
    >
      <CardHeader>
        <CardTitle render={<h3 />}>Dark mode resets after sign-in</CardTitle>
      </CardHeader>
      <CardContent>
        <MoveToFolder
          currentId={current}
          folders={FORUMS}
          labels={{
            current: "Current",
            empty: "No forums match your search.",
            legend: "Move topic to",
            search: "Search forums",
          }}
          onValueChange={setDestination}
          value={destination}
        />
      </CardContent>
      <CardFooter className="justify-between">
        <span role="status">Topic is in {forum?.name}</span>
        <Button disabled={!destination} size="sm" type="submit">
          <FolderOpenIcon aria-hidden weight="duotone" />
          Move topic
        </Button>
      </CardFooter>
    </Card>
  );
};

export default MoveToFolderPreview;
