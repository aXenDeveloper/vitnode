import { removeSpecialCharacters } from "@/lib/special-characters";

/** Reserved for examples, so a made-up address never reaches a real person. */
const EMAIL_DOMAIN = "example.com";

/** The address of a member the setup file only names, or `null` without one. */
export const defaultEmail = (name: string): null | string => {
  const local = removeSpecialCharacters(name)
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/^[._-]+|[._-]+$/g, "");

  return local === "" ? null : `${local}@${EMAIL_DOMAIN}`;
};
