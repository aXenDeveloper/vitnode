import { z } from "zod";

import type { RealtimeDeliveryCommand } from "@/ws/realtime";

import { VITNODE_HUB_MAX_BATCH } from "./hub-options";

export * from "./hub-options";

/** One command from a Worker to its hub. */
export type VitNodeHubCommand =
  | RealtimeDeliveryCommand
  | { data: unknown; origin: string; topic: string; type: "instance" }
  | { name: string; payload: unknown; type: "host" };

const id = z.string().min(1).max(256);
const userId = z.number().int().nonnegative();
const json = z.unknown();

const hubCommandSchema = z.discriminatedUnion("type", [
  z.strictObject({ data: json, id, type: z.literal("broadcast") }),
  z.strictObject({
    deviceId: z.number().int().nonnegative().nullable(),
    type: z.literal("closeUser"),
    userId,
  }),
  z.strictObject({
    type: z.literal("closeUsers"),
    userIds: z.array(userId).max(VITNODE_HUB_MAX_BATCH),
  }),
  z.strictObject({
    data: json,
    id,
    type: z.literal("sendToUser"),
    userId,
  }),
  z.strictObject({
    id,
    messages: z
      .array(z.strictObject({ data: json, userId }))
      .max(VITNODE_HUB_MAX_BATCH),
    type: z.literal("sendToUsers"),
  }),
  z.strictObject({
    data: json,
    id,
    room: z.string().min(1).max(512),
    type: z.literal("toRoom"),
  }),
  z.strictObject({
    name: z.string().min(1).max(128),
    payload: json,
    type: z.literal("host"),
  }),
  // A shard telling its peers (`publishToInstances`).
  z.strictObject({
    data: json,
    origin: z.string().min(1).max(256),
    topic: z.string().min(1).max(256),
    type: z.literal("instance"),
  }),
]);

/**
 * Validates a command that crossed the Worker/hub boundary.
 *
 * @throws {z.ZodError} For anything but a known, bounded command.
 */
export const parseVitNodeHubCommand = (input: unknown): VitNodeHubCommand =>
  hubCommandSchema.parse(input);
