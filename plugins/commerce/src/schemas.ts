import { z } from "zod";
export const settingsSchema = z.object({
  name: z.string().trim().min(1).max(100),
  currency: z.enum(["PLN", "EUR", "USD", "GBP"]),
  timezone: z
    .string()
    .trim()
    .max(80)
    .refine(zone => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return !!zone;
      } catch {
        return false;
      }
    }),
  enabled: z.boolean(),
});
