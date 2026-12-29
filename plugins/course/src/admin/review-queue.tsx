import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { discover } from "./discover-client";

export function ReviewQueue({ courseId }: { courseId: number }) {
  const [page, setPage] = useState(1);
  const [open, toggle] = useState(false);
  const t = useTranslations("@vitnode/course.discover");
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["@vitnode/course", "queue", courseId, page],
    gcTime: 0,
    enabled: open,
    queryFn: async () => await discover({ type: "queue", courseId, page }),
  });
  const update = useMutation({
    mutationFn: discover,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["@vitnode/course"] });
      toast.success(t("saved"));
    },
    onError: () => toast.error(t("error")),
  });
  return (
    <details
      onToggle={e => toggle(e.currentTarget.open)}
      className="bg-card rounded-xl border p-4"
    >
      <summary className="cursor-pointer font-semibold">
        {t("moderate")}
      </summary>
      {query.isError && <p role="alert">{t("error")}</p>}
      {query.data?.queue?.length === 0 && <p className="mt-4">{t("empty")}</p>}
      {query.data?.queue?.map(r => (
        <article key={r.userId} className="mt-4 grid gap-2 border-t pt-4">
          <p>
            {r.name} · ★ {r.rating}/5 · {t(r.published ? "public" : "pending")}
          </p>
          <p className="wrap-anywhere whitespace-pre-wrap">{r.body}</p>
          <div className="flex flex-wrap gap-2">
            {(["approve", "remove"] as const).map(decision =>
              r.published && decision === "approve" ? null : (
                <Button
                  key={decision}
                  variant="outline"
                  disabled={update.isPending}
                  onClick={() =>
                    update.mutate({
                      type: "moderate",
                      courseId,
                      userId: r.userId,
                      updatedAt: r.updatedAt,
                      decision,
                    })
                  }
                >
                  {t(decision)}
                </Button>
              ),
            )}
          </div>
        </article>
      ))}
      {page > 1 && (
        <Button variant="ghost" onClick={() => setPage(page - 1)}>
          {t("prev")}
        </Button>
      )}
      {query.data?.more && (
        <Button variant="ghost" onClick={() => setPage(page + 1)}>
          {t("next")}
        </Button>
      )}
    </details>
  );
}
