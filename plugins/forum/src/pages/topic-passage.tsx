import { Button } from "@vitnode/core/components/ui/button";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { PassageView } from "@/protected/contract";

import { manifest } from "@/manifest.gen";

const readPassage = async (
  id: number,
  reveal: "0" | "1",
): Promise<PassageView> => {
  const response = await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "forum",
    path: "/topics/{id}/protected",
    args: { params: { id }, query: { reveal } },
  });
  if (response.status !== 200) throw new Error("Passage unavailable.");

  return await response.json();
};

/** Never put the revealed text in SSR data, a shared cache or the query client. */
const Reader = ({ id }: { id: number }) => {
  const t = useTranslations("@vitnode/forum.topics.passage");
  const locale = useLocale();
  const [view, setView] = React.useState<PassageView | null>(null);
  const [status, setStatus] = React.useState<
    "idle" | "pending" | "locked" | "error"
  >("idle");

  React.useEffect(() => {
    let current = true;
    void readPassage(id, "0").then(
      result => {
        if (current) setView(result);
      },
      () => {
        if (current) setStatus("error");
      },
    );

    return () => {
      current = false;
    };
  }, [id]);

  const reveal = async () => {
    setStatus("pending");
    try {
      const result = await readPassage(id, "1");
      setView(result);
      setStatus(result.text === null ? "locked" : "idle");
    } catch {
      setStatus("error");
    }
  };

  const hint = view?.hint;
  if (!hint && status !== "error") return null;

  return (
    <section className="my-3 flex flex-col items-start gap-2 rounded-xl border p-4 text-sm">
      <strong>{t("title")}</strong>
      {view?.text ? (
        <>
          <p className="[overflow-wrap:anywhere] whitespace-pre-wrap">
            {view.text}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => setView({ ...view, text: null })}
          >
            {t("hide")}
          </Button>
        </>
      ) : (
        <>
          {hint ? (
            <p className="text-muted-foreground">
              {t(`kind.${hint.kind}`)}
              {hint.minimum !== null ? ` · ${hint.minimum}` : null}
              {hint.at
                ? ` · ${new Date(hint.at).toLocaleString(locale)}`
                : null}
            </p>
          ) : null}
          {status === "locked" ? <p role="status">{t("locked")}</p> : null}
          {status === "error" ? <p role="alert">{t("failed")}</p> : null}
          <Button
            disabled={status === "pending"}
            onClick={() => void reveal()}
            type="button"
            variant="outline"
          >
            {t(status === "error" ? "retry" : "show")}
          </Button>
        </>
      )}
    </section>
  );
};

/** A session switch drops revealed text, including an outstanding request. */
export const TopicPassage = ({ topicId }: { topicId: number }) => {
  const user = useSessionQuery().data?.user;

  return <Reader id={topicId} key={`${topicId}/${user?.id ?? "guest"}`} />;
};
