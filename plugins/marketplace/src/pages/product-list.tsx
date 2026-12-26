import {
  ArchiveIcon,
  FileArrowUpIcon,
  PackageIcon,
  PencilSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@vitnode/core/components/ui/button";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { lazy } from "react";

import { Editor } from "./editor";
import {
  actions,
  panel,
  Placeholder,
  plugin,
  row,
  small,
  useMoney,
  useSave,
  useText,
} from "./shared";
import { type DashboardData, type Seller, Status } from "./workspace";

const ProductForm = lazy(async () => ({
  default: (await import("./seller-forms")).ProductForm,
}));
const UploadForm = lazy(async () => ({
  default: (await import("./seller-forms")).UploadForm,
}));

export const ProductList = ({
  seller,
  data,
}: {
  seller: Seller;
  data: DashboardData;
}) => {
  const t = useText(),
    money = useMoney(),
    save = useSave();
  const canEdit =
    data.configured &&
    seller.status === "verified" &&
    seller.role !== "finance";
  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("products")}</h2>
        {canEdit && (
          <Editor
            icon={<PlusIcon aria-hidden />}
            primary
            title={t("add_product")}
            subtitle={t("product_help")}
          >
            {close => (
              <ProductForm
                close={close}
                seller={seller}
                currency={data.currency}
              />
            )}
          </Editor>
        )}
      </div>
      {!data.configured && <p className={small}>{t("setup_needed")}</p>}
      {!data.listings.length ? (
        <Placeholder
          title={t("no_products")}
          description={canEdit ? t("product_help") : undefined}
        />
      ) : (
        <ul className={panel}>
          {data.listings.map(item => (
            <li key={item.id} className={row}>
              <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
                <span className="bg-muted text-foreground grid size-11 shrink-0 place-items-center rounded-lg">
                  <PackageIcon
                    aria-hidden
                    className="size-6"
                    weight="duotone"
                  />
                </span>
                <div className="grid min-w-0 gap-1">
                  <div className={actions}>
                    <h3 className="font-semibold wrap-anywhere">{item.name}</h3>
                    <Status status={item.status} />
                  </div>
                  <p className={small}>
                    {item.category} ·{" "}
                    {item.amount
                      ? money(item.amount, item.currency)
                      : t("free")}{" "}
                    · {t("term", { days: item.days })}
                  </p>
                  {item.fileName ? (
                    <p className={small}>
                      {item.fileName} · {item.version}
                    </p>
                  ) : (
                    !item.source &&
                    item.status === "pending" && (
                      <p className={small}>
                        {t(
                          data.downloads
                            ? "awaiting_upload"
                            : "awaiting_source",
                        )}
                      </p>
                    )
                  )}
                  {item.note && (
                    <p className="text-sm wrap-anywhere">{item.note}</p>
                  )}
                </div>
              </div>
              {canEdit && item.status !== "archived" && (
                <div className={actions}>
                  <Editor
                    title={t("edit")}
                    subtitle={t("resubmit")}
                    icon={<PencilSimpleIcon aria-hidden weight="duotone" />}
                  >
                    {close => (
                      <ProductForm
                        close={close}
                        item={item}
                        seller={seller}
                        currency={data.currency}
                      />
                    )}
                  </Editor>
                  {data.downloads &&
                    (!item.source ||
                      item.source.startsWith("downloads:edition:")) && (
                      <Editor
                        title={t("upload")}
                        subtitle={t("resubmit")}
                        icon={<FileArrowUpIcon aria-hidden weight="duotone" />}
                      >
                        {close => <UploadForm close={close} item={item} />}
                      </Editor>
                    )}
                  <ConfirmActionAlertDialog
                    title={t("archive_title", { name: item.name })}
                    description={t("archive_desc")}
                    textSubmit={t("archive")}
                    onSubmit={async ({ onClose }) =>
                      await save(
                        fetcher({
                          plugin,
                          module: "market",
                          method: "post",
                          path: "/archive",
                          args: { body: { id: item.id, sellerId: seller.id } },
                        }),
                        t("archived_ok"),
                        item.name,
                        onClose,
                      )
                    }
                  >
                    <Button variant="ghost">
                      <ArchiveIcon aria-hidden weight="duotone" />
                      {t("archive")}
                    </Button>
                  </ConfirmActionAlertDialog>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
