import { z } from "zod";

import { oauthProvider, operation, readResource } from "./oauth";

const ME = "https://discord.com/api/v10/users/@me";

export const discordIntegration = (clientId: string, clientSecret: string) => {
  const snowflake = z.string().regex(/^\d{1,20}$/);
  const account = z.object({ id: snowflake });
  const guilds = z.array(account.extend({ name: z.string() }));
  const member = z.object({ roles: z.array(snowflake) });

  return oauthProvider({
    clientId,
    clientSecret,
    authorizationUrl: "https://discord.com/oauth2/authorize",
    identify: async access => (await readResource(access, ME, account)).id,
    identityScope: "identify",
    operations: {
      listGuilds: operation<"listGuilds">(
        "guilds",
        z.strictObject({}),
        async access => readResource(access, `${ME}/guilds`, guilds),
      ),
      getGuildMember: operation<"getGuildMember">(
        "guilds.members.read",
        z.strictObject({ guildId: snowflake }),
        async (access, { guildId }) =>
          readResource(access, `${ME}/guilds/${guildId}/member`, member),
      ),
    },
    revokeUrl: "https://discord.com/api/oauth2/token/revoke",
    revokeWithClientAuth: true,
    tokenUrl: "https://discord.com/api/oauth2/token",
  });
};
