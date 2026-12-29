import { z } from "zod";

export const department = z.enum(["general", "technical", "billing"]);
export const priority = z.enum(["normal", "high", "urgent"]);
const text = z.string().trim().min(1).max(8000);
export const createTicket = z.object({
  subject: z.string().trim().min(3).max(160),
  department,
  body: text,
});
export const action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("reply"), body: text }),
  z.object({ type: z.literal("note"), body: text }),
  z.object({ type: z.literal("claim") }),
  z.object({ type: z.literal("close") }),
  z.object({ type: z.literal("reopen") }),
  z.object({ type: z.literal("priority"), value: priority }),
]);
export const changeTicket = z.object({
  id: z.number().int().positive(),
  version: z.number().int().positive(),
  action,
});
export const ticket = z.object({
  id: z.number(),
  version: z.number().int().positive().optional(),
  subject: z.string(),
  status: z.enum(["new", "staff", "customer", "closed"]),
  department,
  priority,
  assigned: z.boolean(),
  mine: z.boolean(),
  updatedAt: z.string(),
  overdue: z.boolean(),
});
export const inbox = z.object({
  staff: z.boolean(),
  departments: department.array(),
  tickets: ticket.array(),
});
export const thread = z.object({
  id: z.number(),
  version: z.number(),
  messages: z.array(
    z.object({
      id: z.number(),
      internal: z.boolean(),
      staff: z.boolean(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
});
