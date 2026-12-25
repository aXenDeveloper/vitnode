import { buildModule } from "@/api/builders";

import {
  deleteAvatarRoute,
  putAvatarRoute,
  readAvatarRoute,
} from "./routes/avatar.route";
import { createGroupRoute } from "./routes/create.route";
import { deleteGroupRoute } from "./routes/delete.route";
import {
  acceptInviteRoute,
  declineInviteRoute,
} from "./routes/invite-answer.route";
import {
  cancelInviteRoute,
  createInvitesRoute,
  listInvitesRoute,
} from "./routes/invites.route";
import { leaveGroupRoute } from "./routes/leave.route";
import { removeMemberRoute } from "./routes/member-remove.route";
import { memberRoleRoute } from "./routes/member-role.route";
import { transferGroupRoute } from "./routes/transfer.route";
import { updateGroupRoute } from "./routes/update.route";

export const groupsModule = buildModule({
  name: "groups",
  routes: [
    createGroupRoute,
    acceptInviteRoute,
    declineInviteRoute,
    updateGroupRoute,
    deleteGroupRoute,
    leaveGroupRoute,
    transferGroupRoute,
    memberRoleRoute,
    removeMemberRoute,
    listInvitesRoute,
    createInvitesRoute,
    cancelInviteRoute,
    putAvatarRoute,
    deleteAvatarRoute,
    readAvatarRoute,
  ],
});
