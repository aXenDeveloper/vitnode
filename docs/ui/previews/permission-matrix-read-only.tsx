import { Card, CardPanel } from "@vitnode/core/components/ui/card";
import { PermissionMatrix } from "@vitnode/core/components/ui/permission-matrix";

const ROWS = [
  { key: "view", label: "View topics" },
  { key: "reply", label: "Reply to topics" },
  { key: "create", label: "Create topics" },
  { key: "pin", label: "Pin topics" },
  { key: "delete", label: "Delete any topic" },
];

const COLUMNS = [
  { granted: new Set(["view"]), id: "guest", label: "Guest" },
  {
    granted: new Set(["view", "reply", "create"]),
    id: "member",
    label: "Member",
  },
  {
    granted: new Set(["view", "reply", "create", "pin"]),
    id: "moderator",
    label: "Moderator",
  },
  {
    granted: new Set(["view", "reply", "create", "pin", "delete"]),
    id: "admin",
    label: "Admin",
  },
];

const PermissionMatrixReadOnlyPreview = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardPanel className="wrap-normal">
      <PermissionMatrix columns={COLUMNS} label="Forum" rows={ROWS} />
    </CardPanel>
  </Card>
);

export default PermissionMatrixReadOnlyPreview;
