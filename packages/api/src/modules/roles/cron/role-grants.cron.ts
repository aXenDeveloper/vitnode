import { buildCron } from "@/lib/cron";
import { RoleGrantsModel } from "@/models/role-grants";

export const expireRoleGrantsCron = buildCron({
  name: "role-grants-expire",
  description:
    "End temporary roles whose time is up and give members their previous role back",
  schedule: "* * * * *",
  handler: async c => {
    await new RoleGrantsModel(c).expireDue();
  },
});

export const remindRoleGrantsCron = buildCron({
  name: "role-grants-remind",
  description: "Remind members a few days before their temporary role ends",
  schedule: "0 * * * *",
  handler: async c => {
    await new RoleGrantsModel(c).remindDue();
  },
});
