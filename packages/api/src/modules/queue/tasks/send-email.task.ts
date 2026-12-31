import { z } from "zod";

import { buildQueueTask } from "@/builders";
import { openWithKey, sealWithKey } from "@/lib/crypto/secret-box";
import { zodEmailHeaders } from "@/lib/email-headers";

const PURPOSE = "vitnode:queue:send-email";

const emailKey = async (): Promise<CryptoKey> => {
  const encoded = process.env.VITNODE_EMAIL_QUEUE_KEY;
  if (!encoded || !/^[0-9a-f]{64}$/i.test(encoded))
    throw new Error(
      "VITNODE_EMAIL_QUEUE_KEY must contain 32 random bytes encoded as hex.",
    );
  return await crypto.subtle.importKey(
    "raw",
    Buffer.from(encoded, "hex"),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
};

const message = z.object({
  to: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string(),
  replyTo: z.string().optional(),
  headers: zodEmailHeaders.optional(),
});

// Plain rows from earlier versions and ordinary, non-sensitive mail remain readable.
export const sendEmailPayloadSchema = z.union([
  z.object({ sealed: z.string() }),
  message,
]);

export const sealEmail = async (email: z.infer<typeof message>) => ({
  sealed: await sealWithKey(await emailKey(), PURPOSE, JSON.stringify(email)),
});

export const sendEmailQueueTask = buildQueueTask({
  name: "send-email",
  payload: sendEmailPayloadSchema,
  description: "Deliver a rendered email through the configured provider.",
  handler: async (c, email) => {
    if (!("sealed" in email)) {
      await c.get("email").deliver(email);
      return;
    }
    try {
      const data = await openWithKey(await emailKey(), PURPOSE, email.sealed);
      await c.get("email").deliver(message.parse(JSON.parse(data)));
    } catch {
      // Provider exceptions may quote the message. Queue errors reach logs and AdminCP.
      throw new Error(
        "Sensitive email delivery failed. Check the email adapter and queue key.",
      );
    }
  },
});
