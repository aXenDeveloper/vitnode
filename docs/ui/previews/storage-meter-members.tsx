import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  StorageMeter,
  type StorageMeterLabels,
} from "@vitnode/core/components/ui/storage-meter";

const MIB = 1024 * 1024;

const MEMBERS = [
  { limit: 512, name: "Lena Fischer", used: 640 },
  { limit: 2048, name: "Noah Patel", used: 1331 },
  { limit: null, name: "Maya Chen", used: 3277 },
];

const labels: StorageMeterLabels = {
  almostFull: "Almost full",
  free: size => <>{size} free</>,
  full: "Over quota",
  of: limit => `of ${limit}`,
  percentUsed: percent => <>{percent} used</>,
  used: "used, no quota",
};

const StorageMeterMembersPreview = () => (
  <Card className="not-prose w-full max-w-md" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Storage by member</CardTitle>
    </CardHeader>
    <CardPanel render={<ul />}>
      {MEMBERS.map(member => (
        <li className="p-4" key={member.name}>
          <StorageMeter
            label={member.name}
            labels={labels}
            limitBytes={member.limit === null ? null : member.limit * MIB}
            usedBytes={member.used * MIB}
          />
        </li>
      ))}
    </CardPanel>
  </Card>
);

export default StorageMeterMembersPreview;
