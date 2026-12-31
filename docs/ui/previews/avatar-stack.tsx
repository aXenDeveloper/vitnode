import { FileTextIcon } from "@phosphor-icons/react/ssr";
import { AvatarStack } from "@vitnode/core/components/ui/avatar-stack";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardIcon,
  CardTitle,
} from "@vitnode/core/components/ui/card";

const CONTRIBUTORS = [
  { avatarColor: "0f766e", id: 1, name: "Maya Chen", nameCode: "maya-chen" },
  { avatarColor: "b45309", id: 2, name: "Noah Patel", nameCode: "noah-patel" },
  {
    avatarColor: "1d4ed8",
    id: 3,
    name: "Lena Fischer",
    nameCode: "lena-fischer",
  },
  {
    avatarColor: "be123c",
    id: 4,
    name: "Omar Haddad",
    nameCode: "omar-haddad",
  },
  { avatarColor: "4d7c0f", id: 5, name: "Iris Novak", nameCode: "iris-novak" },
  {
    avatarColor: "334155",
    id: 6,
    name: "Theo Martin",
    nameCode: "theo-martin",
  },
  { avatarColor: "0369a1", id: 7, name: "Sara Lind", nameCode: "sara-lind" },
];

const AvatarStackPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardIcon>
        <FileTextIcon aria-hidden weight="duotone" />
      </CardIcon>
      <CardTitle render={<h3 />}>Moving to a new server</CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col gap-3">
      <p className="text-muted-foreground leading-relaxed text-pretty">
        A checklist for moving a community without losing uploads or sessions.
      </p>
      <AvatarStack
        overflowLabel={count =>
          count === 1 ? "1 more contributor" : `${count} more contributors`
        }
        users={CONTRIBUTORS}
      />
    </CardContent>
    <CardFooter>{CONTRIBUTORS.length} contributors</CardFooter>
  </Card>
);

export default AvatarStackPreview;
