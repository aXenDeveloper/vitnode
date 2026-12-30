import { type SQL, sql } from "drizzle-orm";

import { core_files } from "@/database/files";

/** The `core_files.metadata` a confidential upload is stored with. */
export const CONFIDENTIAL_FILE_METADATA = { confidential: true } as const;

/** Whether a row is a file between members; see {@link notConfidentialFile}. */
export const isConfidentialFile = ({
  metadata,
}: {
  metadata: unknown;
}): boolean =>
  typeof metadata === "object" &&
  metadata !== null &&
  "confidential" in metadata &&
  metadata.confidential === true;

/**
 * Leaves out files between members, such as attachments of private messages.
 * Every AdminCP read of `core_files` applies it: a permission to manage files
 * is not a permission to read what members send each other.
 */
export const notConfidentialFile = (): SQL =>
  sql`${core_files.metadata}->>'confidential' IS DISTINCT FROM 'true'`;
