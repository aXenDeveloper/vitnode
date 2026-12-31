import type { PassageRule } from "@/protected/contract";

interface Reader {
  author: boolean;
  member: boolean;
  now: number;
  reacted: () => Promise<boolean>;
  replied: () => Promise<boolean>;
  roles: () => Promise<readonly number[]>;
  wroteAtLeast: (minimum: number) => Promise<boolean>;
}

/** Called only after publication and forum access have both been checked. */
export const mayRevealPassage = async (rule: PassageRule, reader: Reader) => {
  if (reader.member && reader.author) return true;
  if (rule.kind === "date") return reader.now >= Date.parse(rule.at);
  if (!reader.member) return false;

  switch (rule.kind) {
    case "member":
      return true;
    case "roles": {
      const roles = await reader.roles();

      return rule.ids.some(id => roles.includes(id));
    }
    case "reply":
      return await reader.replied();
    case "reaction":
      return await reader.reacted();
    case "posts":
      return await reader.wroteAtLeast(rule.minimum);
    default:
      return false;
  }
};
