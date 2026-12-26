import { AutoForm } from "@vitnode/core/components/form/auto-form";
import { AutoFormSheetFooter } from "@vitnode/core/components/form/auto-form-sheet-footer";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { z } from "zod";

import type { Listing, Seller } from "./workspace";

import { plugin, useSave, useText } from "./shared";
export const VerifyForm = ({
  close,
  seller,
}: {
  close: () => void;
  seller: Seller;
}) => {
  const t = useText(),
    save = useSave();
  const status = z.enum(["verified", "rejected", "suspended"]);
  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        status: status,
        note: z.string().trim().max(1000).default(""),
      })}
      fields={[
        {
          id: "status",
          component: p => (
            <AutoFormSelect
              {...p}
              label={t("decision")}
              labels={status.options.map(value => ({ value, label: t(value) }))}
            />
          ),
        },
        {
          id: "note",
          component: p => (
            <AutoFormTextarea {...p} label={t("note")} rows={5} />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.status}
            {r.note}
          </div>
          <AutoFormSheetFooter submitLabel={t("confirm_decision")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/verify",
            args: {
              body: { ...values, id: seller.id, revision: seller.revision },
            },
          }),
          t("reviewed"),
          seller.name,
          close,
        );
      }}
    />
  );
};
export const ModerateForm = ({
  close,
  item,
}: {
  close: () => void;
  item: Listing;
}) => {
  const t = useText(),
    save = useSave();
  const status = z.enum(["approved", "rejected", "archived"]);
  const specify = !item.source && !item.fileName;
  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z
        .object({
          status: status,
          source: z.string().trim().max(180).default(""),
          note: z.string().trim().max(1000).default(""),
        })
        .refine(
          data =>
            !specify ||
            data.status !== "approved" ||
            /^[@\w/-]+:[\w-]+:[\w-]+$/.test(data.source),
          { path: ["source"], message: t("source_help") },
        )}
      fields={[
        {
          id: "status",
          component: p => (
            <AutoFormSelect
              {...p}
              label={t("decision")}
              labels={status.options.map(value => ({
                value,
                label: t(value),
                disabled: value === "approved" && item.status !== "pending",
              }))}
            />
          ),
        },
        {
          id: "source",
          hidden: v => !specify || v.status !== "approved",
          component: p => (
            <AutoFormInput
              {...p}
              label={t("source")}
              tip={t("source_help")}
              placeholder="downloads:edition:12"
            />
          ),
        },
        {
          id: "note",
          component: p => (
            <AutoFormTextarea {...p} label={t("note")} rows={5} />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.status}
            {r.source}
            {r.note}
          </div>
          <AutoFormSheetFooter submitLabel={t("confirm_decision")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          fetcher({
            plugin,
            module: "admin",
            method: "post",
            path: "/moderate",
            args: {
              body: {
                ...values,
                source:
                  values.status === "approved" && specify
                    ? values.source
                    : undefined,
                id: item.id,
                revision: item.revision,
              },
            },
          }),
          t("reviewed"),
          item.name,
          close,
        );
      }}
    />
  );
};
