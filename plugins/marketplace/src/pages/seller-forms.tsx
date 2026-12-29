import {
  AutoForm,
  type ItemAutoFormComponentProps,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormSheetFooter } from "@vitnode/core/components/form/auto-form-sheet-footer";
import { AutoFormFieldFrame } from "@vitnode/core/components/form/common/field-frame";
import { AutoFormInput } from "@vitnode/core/components/form/fields/input";
import { AutoFormNumber } from "@vitnode/core/components/form/fields/number";
import { AutoFormSelect } from "@vitnode/core/components/form/fields/select";
import { AutoFormTextarea } from "@vitnode/core/components/form/fields/textarea";
import { FormControl } from "@vitnode/core/components/ui/form";
import { Input } from "@vitnode/core/components/ui/input";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { z } from "zod";

import type { DashboardData, Listing, Seller } from "./workspace";

import { plugin, useSave, useText } from "./shared";
export const SellerForm = ({
  close,
  seller,
}: {
  close: () => void;
  seller?: Seller;
}) => {
  const t = useText(),
    save = useSave();

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        name: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .default(seller?.name ?? ""),
        description: z
          .string()
          .trim()
          .max(4000)
          .default(seller?.description ?? ""),
      })}
      fields={[
        {
          id: "name",
          component: p => <AutoFormInput {...p} label={t("seller_name")} />,
        },
        {
          id: "description",
          component: p => (
            <AutoFormTextarea {...p} label={t("description")} rows={5} />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.name}
            {r.description}
          </div>
          <AutoFormSheetFooter submitLabel={t("submit_review")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          fetcher({
            plugin,
            module: "market",
            method: "post",
            path: "/seller",
            args: {
              body: { ...values, id: seller?.id, revision: seller?.revision },
            },
          }),
          t("seller_submitted"),
          values.name,
          close,
        );
      }}
    />
  );
};
export const TeamForm = ({
  close,
  seller,
  member,
}: {
  close: () => void;
  seller: Seller;
  member?: DashboardData["members"][number];
}) => {
  const t = useText(),
    save = useSave();

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        userId: z
          .int()
          .min(1)
          .max(2147483647)
          .default(member?.userId ?? 0),
        role: z.enum(["editor", "finance"]).default(member?.role ?? "editor"),
      })}
      fields={[
        {
          id: "userId",
          component: p => (
            <AutoFormNumber
              {...p}
              label={t("member_id")}
              min={1}
              readOnly={!!member}
            />
          ),
        },
        {
          id: "role",
          component: p => (
            <AutoFormSelect
              {...p}
              label={t("role")}
              labels={[
                {
                  value: "editor",
                  label: t("editor"),
                  description: t("editor_help"),
                },
                {
                  value: "finance",
                  label: t("finance"),
                  description: t("finance_help"),
                },
              ]}
            />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.userId}
            {r.role}
          </div>
          <AutoFormSheetFooter submitLabel={t("save")} />
        </>
      )}
      onSubmit={async values => {
        await save(
          fetcher({
            plugin,
            module: "market",
            method: "post",
            path: "/member",
            args: {
              body: {
                ...values,
                userId: member?.userId ?? values.userId,
                sellerId: seller.id,
              },
            },
          }),
          t("team_saved"),
          seller.name,
          close,
        );
      }}
    />
  );
};
export const ProductForm = ({
  close,
  seller,
  currency,
  item,
}: {
  close: () => void;
  seller: Seller;
  currency: string;
  item?: Listing;
}) => {
  const t = useText(),
    save = useSave();

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        name: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .default(item?.name ?? ""),
        category: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .default(item?.category ?? ""),
        description: z
          .string()
          .trim()
          .max(4000)
          .default(item?.description ?? ""),
        price: z
          .number()
          .min(0)
          .max(999999.99)
          .multipleOf(0.01)
          .default((item?.amount ?? 0) / 100),
        days: z
          .int()
          .min(1)
          .max(3650)
          .default(item?.days ?? 365),
      })}
      fields={[
        {
          id: "name",
          component: p => <AutoFormInput {...p} label={t("product_name")} />,
        },
        {
          id: "category",
          component: p => <AutoFormInput {...p} label={t("category")} />,
        },
        {
          id: "description",
          component: p => (
            <AutoFormTextarea {...p} label={t("description")} rows={4} />
          ),
        },
        {
          id: "price",
          component: p => (
            <AutoFormNumber
              {...p}
              label={t("price")}
              min={0}
              step={0.01}
              format={{ maximumFractionDigits: 2 }}
              unitLabel={currency}
              tip={t("price_help")}
            />
          ),
        },
        {
          id: "days",
          component: p => (
            <AutoFormNumber
              {...p}
              label={t("license_days")}
              min={1}
              max={3650}
            />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.name}
            {r.category}
            {r.description}
            {r.price}
            {r.days}
          </div>
          <AutoFormSheetFooter submitLabel={t("submit_review")} />
        </>
      )}
      onSubmit={async ({ price, ...values }) => {
        await save(
          fetcher({
            plugin,
            module: "market",
            method: "post",
            path: "/listing",
            args: {
              body: {
                ...values,
                amount: Math.round(price * 100),
                id: item?.id,
                revision: item?.revision,
                sellerId: seller.id,
              },
            },
          }),
          t("product_submitted"),
          values.name,
          close,
        );
      }}
    />
  );
};
export const UploadForm = ({
  close,
  item,
}: {
  close: () => void;
  item: Listing;
}) => {
  const t = useText(),
    save = useSave();

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      formSchema={z.object({
        version: z.string().trim().min(1).max(64),
        file: z.file().max(25 * 1024 * 1024),
        changelog: z.string().trim().max(4000).default(""),
      })}
      fields={[
        {
          id: "version",
          component: p => (
            <AutoFormInput {...p} label={t("version")} placeholder="1.0.0" />
          ),
        },
        { id: "file", component: p => <PackageField {...p} /> },
        {
          id: "changelog",
          component: p => (
            <AutoFormTextarea {...p} label={t("changelog")} rows={5} />
          ),
        },
      ]}
      layout={r => (
        <>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-4">
            {r.version}
            {r.file}
            {r.changelog}
          </div>
          <AutoFormSheetFooter submitLabel={t("upload")} />
        </>
      )}
      onSubmit={async values => {
        const formData = new FormData();
        formData.set("id", String(item.id));
        formData.set("sellerId", String(item.sellerId));
        formData.set("version", values.version);
        formData.set("changelog", values.changelog);
        formData.set("file", values.file);
        await save(
          fetcher({
            plugin,
            module: "market",
            method: "post",
            path: "/upload",
            formData,
          }),
          t("uploaded"),
          item.name + " " + values.version,
          close,
        );
      }}
    />
  );
};

const PackageField = ({ field }: ItemAutoFormComponentProps) => {
  const t = useText();
  return (
    <AutoFormFieldFrame label={t("file")} tip={t("formats")}>
      <FormControl>
        <Input
          name={field.name}
          accept=".pdf,.zip"
          onBlur={field.onBlur}
          onChange={e => field.onChange(e.target.files?.[0])}
          type="file"
        />
      </FormControl>
    </AutoFormFieldFrame>
  );
};
