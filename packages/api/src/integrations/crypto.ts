import { createHmac } from "node:crypto";

import { openWithKey, sealWithKey } from "@/lib/crypto/secret-box";

const secret = () => process.env.VITNODE_OAUTH_SECRET?.trim();

/** A dedicated high-entropy secret, provisioned outside of the database. */
export const isIntegrationSecretConfigured = () =>
  (secret()?.length ?? 0) >= 32;

const loadKey = async () => {
  const value = secret();
  if (!value || value.length < 32)
    throw new Error(
      "Configure VITNODE_OAUTH_SECRET before enabling integrations.",
    );

  return await crypto.subtle.importKey(
    "raw",
    createHmac("sha256", value).update("vitnode:oauth:v1").digest(),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
};

export const sealCredential = async (purpose: string, value: string) =>
  await sealWithKey(await loadKey(), purpose, value);

export const openCredential = async (purpose: string, sealed: string) =>
  await openWithKey(await loadKey(), purpose, sealed);
