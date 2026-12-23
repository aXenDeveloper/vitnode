import { z } from "zod";

/**
 * Who wrote a public record that has no account, served beside a person field
 * as `<field>Attribution`. Show a guest's name as plain text marked as a guest:
 * it belongs to nobody on this site, so it gets no profile link, no avatar and
 * no actions, and two records with the same name share no author.
 */
export type ContentPublicAttribution =
  | { name: string; type: "guest" }
  | { type: "anonymous" }
  | { type: "deleted" }
  | { type: "unknown" };

/** Validates a {@link ContentPublicAttribution}; add `.nullable()` for a field. */
export const zodContentPublicAttribution = z.discriminatedUnion("type", [
  z.object({ name: z.string(), type: z.literal("guest") }),
  z.object({ type: z.literal("anonymous") }),
  z.object({ type: z.literal("deleted") }),
  z.object({ type: z.literal("unknown") }),
]);
