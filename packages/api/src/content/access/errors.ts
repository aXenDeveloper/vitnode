import type { ContentAccessErrorCode } from "./const";
import type { ContentAccessAction } from "./policy";

import { ContentEngineError } from "../errors";

/**
 * Access rules that can't be stored. Nothing was written, and a transaction
 * passed in stays usable.
 *
 * - `invalidAccess`: a rule is missing or malformed, or the collection takes
 *   no rules. `action` names the rule when it is about one.
 * - `notFound`: no such scope, or its family has no access rules.
 * - `unknownRole`: `roleIds` don't exist, or name the guest role. Let guests in
 *   with `includeGuests`.
 * - `unsupportedStorage`: downloads can't be restricted, because the storage
 *   adapter has no private store.
 */
export class ContentAccessRulesError extends ContentEngineError {
  constructor(
    message: string,
    {
      action = null,
      code,
      family,
      roleIds = [],
    }: {
      action?: ContentAccessAction | null;
      code: ContentAccessErrorCode;
      family: string;
      roleIds?: number[];
    },
  ) {
    super(message, { contentTypeId: family });

    this.name = "ContentAccessRulesError";
    this.action = action;
    this.code = code;
    this.detail = message;
    this.roleIds = roleIds;
  }

  readonly action: ContentAccessAction | null;
  readonly code: ContentAccessErrorCode;
  /** The message without the family's id in front. */
  readonly detail: string;
  /** The refused role ids of `unknownRole`. */
  readonly roleIds: number[];
}
