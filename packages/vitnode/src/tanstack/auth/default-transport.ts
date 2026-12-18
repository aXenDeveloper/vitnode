import { fetcher } from "@/tanstack/fetcher";

import { createAuthTransport } from "./create-transport";

/** The browser handles response cookies itself. */
export const defaultAuthTransport = createAuthTransport(fetcher);

export const readSessionFromApi = defaultAuthTransport.readSession;
