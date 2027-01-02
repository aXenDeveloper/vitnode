/**
 * What a plugin needs to add its own section to the file `vitnode setup` reads:
 * default-export {@link defineSetup} from the plugin's `src/setup.ts`.
 * Server-only.
 */
export {
  defineSetup,
  type SetupClient,
  type SetupComment,
  type SetupDiscussion,
  type SetupItem,
  type SetupKit,
  type SetupPost,
  type SetupReaction,
  type SetupRequest,
  type SetupSection,
  type SetupSite,
  type SetupTarget,
} from "./setup/define";
