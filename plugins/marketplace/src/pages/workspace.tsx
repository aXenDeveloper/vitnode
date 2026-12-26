import type { z } from "zod";

import { useRouter } from "@tanstack/react-router";
import { Badge } from "@vitnode/core/components/ui/badge";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";

import type { dashboardView } from "../api/seller-policy";

import { useText } from "./shared";
export type DashboardData = z.output<typeof dashboardView>;
export type Seller = DashboardData["sellers"][number];
export type Listing = DashboardData["listings"][number];

const variants = {
  pending: "warning",
  verified: "success",
  approved: "success",
  suspended: "destructive",
  archived: "secondary",
  rejected: "destructive",
  requested: "warning",
  paid: "success",
  open: "warning",
  resolved: "success",
} as const;
export const Status = ({ status }: { status: keyof typeof variants }) => {
  const t = useText();
  return <Badge variant={variants[status]}>{t(status)}</Badge>;
};
export const SellerPicker = ({
  sellers,
  selected,
  base,
}: {
  sellers: { id: number; name: string }[];
  selected: number;
  base: string;
}) => {
  const t = useText(),
    router = useRouter();
  return (
    <NativeSelect
      aria-label={t("select_seller")}
      value={selected}
      onChange={event =>
        void router.navigate({ href: base + "?seller=" + event.target.value })
      }
    >
      {sellers.map(s => (
        <NativeSelectOption key={s.id} value={s.id}>
          {s.name} · #{s.id}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
};
