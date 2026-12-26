import { z } from "zod";

import { oauthProvider, operation, readResource } from "./oauth";

export const googleIntegration = (clientId: string, clientSecret: string) => {
  const account = z.object({ sub: z.string().min(1).max(255) });
  const timestamp = z.iso.datetime({ offset: true });
  const interval = z
    .strictObject({ timeMax: timestamp, timeMin: timestamp })
    .refine(
      ({ timeMax, timeMin }) => Date.parse(timeMax) > Date.parse(timeMin),
    );
  const availability = z.object({
    calendars: z.object({
      primary: z.object({
        // A successful HTTP response can still contain a calendar-level error.
        errors: z.array(z.unknown()).max(0).optional(),
        busy: z.array(z.object({ end: timestamp, start: timestamp })),
      }),
    }),
  });

  return oauthProvider({
    clientId,
    clientSecret,
    authorizationParams: {
      access_type: "offline",
      include_granted_scopes: "true",
      prompt: "consent",
    },
    authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    identify: async access =>
      (
        await readResource(
          access,
          "https://openidconnect.googleapis.com/v1/userinfo",
          account,
        )
      ).sub,
    identityScope: "openid",
    operations: {
      freeBusy: operation<"freeBusy">(
        "https://www.googleapis.com/auth/calendar.freebusy",
        interval,
        async (access, times) => {
          const result = await readResource(
            access,
            "https://www.googleapis.com/calendar/v3/freeBusy",
            availability,
            {
              ...times,
              items: [{ id: "primary" }],
            },
          );

          return result.calendars.primary.busy;
        },
      ),
    },
    revokeUrl: "https://oauth2.googleapis.com/revoke",
    tokenUrl: "https://oauth2.googleapis.com/token",
  });
};
