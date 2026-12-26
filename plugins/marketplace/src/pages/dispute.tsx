import { ChatCircleTextIcon } from "@phosphor-icons/react/ssr";
import { lazy } from "react";
import { useFormatter } from "use-intl";

import type { Dispute } from "./financial-data";

import { Editor } from "./editor";
import { actions, small, useText } from "./shared";
import { Status } from "./workspace";

const DisputeForm = lazy(async () => ({
  default: (await import("./finance-forms")).DisputeForm,
}));
export const DisputeThread = ({
  item,
  orderId,
  view,
}: {
  item: Dispute | null;
  orderId: string;
  view: "buyer" | "staff" | "seller";
}) => {
  const t = useText(),
    format = useFormatter();
  const type = view === "staff" ? "resolve" : "reply";
  return (
    <section className="grid min-w-0 gap-2">
      <div className={actions}>
        <code className="text-muted-foreground text-xs wrap-anywhere">
          {orderId}
        </code>
        {item && (
          <>
            <Status status={item.status} />
            <span className={small}>
              {format.dateTime(new Date(item.created), { dateStyle: "medium" })}
            </span>
          </>
        )}
      </div>
      {item && (
        <dl className="grid gap-2">
          {(["reason", "reply", "resolution"] as const).map(
            field =>
              item[field] && (
                <div className="grid gap-1" key={field}>
                  <dt className={small}>{t(field)}</dt>
                  <dd className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                    {item[field]}
                  </dd>
                </div>
              ),
          )}
        </dl>
      )}
      {view === "buyer"
        ? !item && (
            <div>
              <Editor
                title={t("dispute")}
                subtitle={t("dispute_help")}
                icon={<ChatCircleTextIcon aria-hidden weight="duotone" />}
              >
                {close => (
                  <DisputeForm
                    close={close}
                    request={{ type: "dispute", orderId }}
                  />
                )}
              </Editor>
            </div>
          )
        : item?.status === "open" && (
            <div>
              <Editor
                title={t(type)}
                subtitle={
                  type === "resolve" ? t("resolve_help") : t("reply_help")
                }
                icon={<ChatCircleTextIcon aria-hidden weight="duotone" />}
              >
                {close => (
                  <DisputeForm close={close} request={{ type, id: item.id }} />
                )}
              </Editor>
            </div>
          )}
    </section>
  );
};
