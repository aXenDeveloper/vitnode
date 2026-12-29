import { z } from "zod";

export const editionId = (source: string) => {
  const match = /^downloads:edition:([1-9]\d{0,9})$/.exec(source);
  const id = match ? Number(match[1]) : 0;
  return id <= 2147483647 ? id : 0;
};

export const sale = z.object({
  source: z.string().refine(value => !!editionId(value)),
  days: z.int().min(1).max(3650),
  productId: z.int().positive(),
  variant: z.string().trim().min(1).max(100),
});

export const terms = z
  .object({
    activationLimit: z.int().min(1).max(1000).default(1),
    refundDays: z.int().min(0).max(3650).default(0),
    maxDownloads: z.int().min(0).max(1000).default(0),
  })
  .strict();

export interface SaleOperation {
  userId: number;
  item: z.infer<typeof sale>;
  key: string;
}

export const grantSource = (key: string) => "commerce:" + key;
export const purchasedGrant = (
  { userId, item, key }: SaleOperation,
  activationLimit: number,
) => {
  const { source, days, productId, variant } = sale.parse(item);
  return {
    userId,
    source: grantSource(key),
    editionId: editionId(source),
    renewalKey: "commerce:" + String(productId) + ":" + variant,
    activationLimit,
    useDays: days,
    downloadDays: days,
    updateDays: days,
  };
};

export const eligibleForRefund = (
  policy: Pick<z.infer<typeof terms>, "refundDays" | "maxDownloads">,
  evidence: {
    createdAt: Date;
    downloadCount: number;
    activated: boolean;
    renewed: boolean;
  },
  now: Date,
) => {
  const age = now.getTime() - evidence.createdAt.getTime();
  return (
    age >= 0 &&
    age < policy.refundDays * 86400000 &&
    evidence.downloadCount <= policy.maxDownloads &&
    !evidence.activated &&
    !evidence.renewed
  );
};
