import { manifest } from "../manifest";
import { defineRoleSettings } from "./role-settings";

/** Role editor grants are independent of whether the host mounts the endpoint. */
export const coreRoleSettings = defineRoleSettings(manifest, {
  mcp: {
    access: { type: "boolean", default: false, guests: false },
  },
});
