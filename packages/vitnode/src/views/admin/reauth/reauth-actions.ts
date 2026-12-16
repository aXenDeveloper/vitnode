import type { AdminReauthRequest } from "@/lib/fetcher/admin-reauth";

/** The label keys under `admin.global.reauth.actions`. */
export type AdminReauthActionKey =
  | "activity_export"
  | "notifications_delete"
  | "other"
  | "roles"
  | "staff"
  | "user_delete"
  | "user_devices"
  | "user_passkey"
  | "user_password"
  | "user_sso"
  | "user_update"
  | "user_verify_email";

const USER_ACTIONS: {
  key: AdminReauthActionKey;
  method: string;
  path: string;
}[] = [
  { key: "user_password", method: "put", path: "/{id}/password" },
  { key: "user_passkey", method: "delete", path: "/{id}/passkeys/{passkeyId}" },
  { key: "user_sso", method: "delete", path: "/{id}/sso/{providerId}" },
  { key: "user_verify_email", method: "post", path: "/{id}/verify-email" },
  { key: "user_delete", method: "delete", path: "/{id}" },
  { key: "user_devices", method: "delete", path: "/{id}/devices" },
  { key: "user_update", method: "patch", path: "/{id}" },
];

/**
 * Names the change waiting on a confirmation, from the request the server
 * refused. A request this list does not know is "a sensitive change".
 */
export const adminReauthActionKey = ({
  method,
  module,
  path,
}: Pick<
  AdminReauthRequest,
  "method" | "module" | "path"
>): AdminReauthActionKey => {
  const verb = method.toLowerCase();
  if (module === "admin/staff") return "staff";
  if (module === "admin/roles") return "roles";
  if (module === "admin/notifications" && path === "/delete-all") {
    return "notifications_delete";
  }
  if (module === "admin/activity-logs" && path === "/export") {
    return "activity_export";
  }
  if (module === "admin/users") {
    return (
      USER_ACTIONS.find(
        action => action.method === verb && action.path === path,
      )?.key ?? "other"
    );
  }

  return "other";
};

/** The target a change is about, when its path names one. */
export const adminReauthTargetId = (
  params: AdminReauthRequest["params"],
): null | string => {
  const id = params.id;

  return typeof id === "string" || typeof id === "number" ? String(id) : null;
};
