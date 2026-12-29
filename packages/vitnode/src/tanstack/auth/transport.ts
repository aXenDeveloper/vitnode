import type { SessionApi } from "./session-api";
import type { AuthActions } from "./transport-operations";

import { defaultAuthTransport } from "./default-transport";
import { registeredAuthTransport } from "./session-transport";

export {
  hasAuthTransport,
  resetAuthTransport,
  setAuthTransport,
} from "./session-transport";

export interface AuthTransport extends AuthActions {
  readSession: () => Promise<SessionApi>;
}

export const authTransport = (): AuthTransport =>
  registeredAuthTransport() ?? defaultAuthTransport;
