import {
  ArticleIcon,
  FileTextIcon,
  PaperPlaneTiltIcon,
} from "@phosphor-icons/react/ssr";
import { AgentPermissions } from "@vitnode/core/components/ui/agent-permissions";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";

const AgentPermissionsReadOnly = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>What Newsletter agent can do</CardTitle>
    </CardHeader>
    <CardContent>
      <AgentPermissions
        groups={[
          {
            id: "blog",
            label: "Blog",
            permissions: [
              {
                icon: <ArticleIcon weight="duotone" />,
                id: "read",
                label: "Read published articles",
              },
              {
                icon: <FileTextIcon weight="duotone" />,
                id: "draft",
                label: "Create article drafts",
              },
              {
                icon: <PaperPlaneTiltIcon weight="duotone" />,
                id: "publish",
                label: "Publish articles",
              },
            ],
          },
        ]}
        labels={{
          count: (on, total) => (
            <>
              {on} of {total}
            </>
          ),
        }}
        value={["read", "draft"]}
      />
    </CardContent>
    <CardFooter>Only administrators can change these grants.</CardFooter>
  </Card>
);

export default AgentPermissionsReadOnly;
