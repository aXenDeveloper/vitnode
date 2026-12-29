export * from "./actions";
export * from "./contract";
export { defaultAuthTransport } from "./default-transport";
export type { AuthLoaderContext } from "./login-route";
export { loadLoginRoute, LOGIN_NAMESPACES } from "./login-route";
export type { LoginRouteProps } from "./login-screen";
export { LoginRouteContent } from "./login-screen";
export * from "./mfa-contract";
export * from "./middleware-config";
export { internalDestination } from "./navigation";
export { removeUserIdentityQueries } from "./queries";
export * from "./recovery";
export type { PasswordResetRouteData } from "./recovery-route";
export { loadPasswordResetRoute } from "./recovery-route";
export type { PasswordResetRouteProps } from "./recovery-screen";
export {
  PasswordRecoveryNotFound,
  PasswordResetRouteContent,
} from "./recovery-screen";
export * from "./redirects";
export { loadRegisterRoute, REGISTER_NAMESPACES } from "./register-route";
export { RegisterRouteContent } from "./register-screen";
export * from "./return-to";
export * from "./route-search";
export * from "./screens";
export type { SessionApi } from "./session-api";
export * from "./session-query";
export { loadSsoCallbackRoute, SSO_CALLBACK_NAMESPACES } from "./sso-route";
export type { SsoCallbackRouteProps } from "./sso-screen";
export { SsoCallbackRouteContent } from "./sso-screen";
export * from "./state";
export * from "./transport";
export * from "./verify-email";
export { loadVerifyEmailRoute } from "./verify-email-route";
export type { VerifyEmailRouteProps } from "./verify-email-screen";
export { VerifyEmailRouteContent } from "./verify-email-screen";

export type { SSOIconSource } from "@/views/auth/sso/icon";
export { ssoIconSource } from "@/views/auth/sso/icon";
export type { SSOIcon, SSOIconComponent } from "@/views/auth/sso/icons";
export { configureSSOIcons } from "@/views/auth/sso/icons";
export type { SSOProvider } from "@/views/auth/sso/providers";
