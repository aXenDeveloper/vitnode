import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  AtIcon,
  EnvelopeIcon,
  GlobeIcon,
  PhoneIcon,
} from "@phosphor-icons/react/ssr";
import { Badge } from "@vitnode/core/components/ui/badge";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
} from "@vitnode/core/components/ui/item";

const Fact = ({
  badge,
  icon: Icon,
  label,
  value,
}: {
  badge?: React.ReactNode;
  icon: PhosphorIcon;
  label: string;
  value: string;
}) => (
  <Item render={<li />}>
    <ItemMedia aria-hidden variant="tile">
      <Icon aria-hidden weight="duotone" />
    </ItemMedia>
    <ItemContent className="min-w-0 gap-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground font-medium wrap-anywhere">{value}</span>
    </ItemContent>
    {badge ? <ItemActions>{badge}</ItemActions> : null}
  </Item>
);

export default function CardGridExample() {
  return (
    <div className="not-prose grid w-full gap-4 md:grid-cols-2">
      <Card variant="secondary">
        <CardHeader>
          <CardTitle render={<h3 />}>Personal information</CardTitle>
        </CardHeader>
        <CardPanel render={<ul />}>
          <Fact icon={PhoneIcon} label="Phone" value="+48 600 700 800" />
          <Fact
            badge={<Badge variant="outline">Auto</Badge>}
            icon={GlobeIcon}
            label="Time zone"
            value="Europe/Warsaw"
          />
        </CardPanel>
      </Card>
      <Card variant="secondary">
        <CardHeader>
          <CardTitle render={<h3 />}>Account</CardTitle>
        </CardHeader>
        <CardPanel render={<ul />}>
          <Fact icon={AtIcon} label="Nickname" value="ada" />
          <Fact
            badge={<Badge variant="success">Verified</Badge>}
            icon={EnvelopeIcon}
            label="Email address"
            value="ada@example.com"
          />
        </CardPanel>
      </Card>
    </div>
  );
}
