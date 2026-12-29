import {
  ArrowsClockwiseIcon,
  ArrowUUpLeftIcon,
} from "@phosphor-icons/react/ssr";
import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { Button } from "@vitnode/core/components/ui/button";
import { useAdminPermission } from "@vitnode/core/tanstack/admin";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useState } from "react";
import { z } from "zod";

import { plugin, useRefresh, useText } from "./shared";
export const Refund = ({
  id,
  remaining,
}: {
  id: string;
  remaining: number;
}) => {
  const can = useAdminPermission({
      plugin,
      module: "store",
      permission: "can_refund",
    }),
    refresh = useRefresh(),
    t = useText();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  if (!can) return null;
  const submit = async (amount: number) => {
    setPending(true);
    try {
      const res = await fetcher({
        plugin,
        module: "admin",
        method: "post",
        path: "/refund",
        args: { body: { id, key, amount } },
      });
      await refresh(res.ok);
      if (res.ok) setKey(crypto.randomUUID());
    } catch {
      await refresh(false);
    } finally {
      setPending(false);
    }
  };
  return (
    <details className="space-y-3">
      <summary>{t("refunds")}</summary>
      <Button
        disabled={pending}
        onClick={() => void submit(0)}
        variant="outline"
      >
        <ArrowsClockwiseIcon aria-hidden />
        {t("sync")}
      </Button>
      {remaining > 0 && (
        <AutoForm
          fields={[
            {
              id: "amount",
              component: p => (
                <AutoFormNumber
                  {...p}
                  description={t("impact")}
                  label={t("refundAmount")}
                />
              ),
            },
          ]}
          formSchema={z.object({
            amount: z.int().min(1).max(remaining).default(remaining),
          })}
          key={remaining}
          onSubmit={async ({ amount }) => submit(amount)}
          submitButtonProps={{
            disabled: pending,
            children: (
              <>
                <ArrowUUpLeftIcon aria-hidden />
                {t("refund")}
              </>
            ),
          }}
        />
      )}
    </details>
  );
};
