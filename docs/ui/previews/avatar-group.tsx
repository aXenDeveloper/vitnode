import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarGroupItem,
} from "@vitnode/core/components/ui/avatar";

const team = [
  { initials: "AL", name: "Ada Lovelace" },
  { initials: "GH", name: "Grace Hopper" },
  { initials: "AT", name: "Alan Turing" },
  { initials: "KJ", name: "Katherine Johnson" },
];

export default function AvatarGroupExample() {
  return (
    <AvatarGroup className="not-prose">
      {team.map(person => (
        <AvatarGroupItem key={person.name} label={person.name}>
          <Avatar size="lg">
            <AvatarFallback>{person.initials}</AvatarFallback>
          </Avatar>
        </AvatarGroupItem>
      ))}
      <AvatarGroupCount>+3</AvatarGroupCount>
    </AvatarGroup>
  );
}
