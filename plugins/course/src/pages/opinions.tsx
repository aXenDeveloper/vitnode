import { StarIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations, useFormatter } from "use-intl";

import type { Opinions } from "@/discovery";

import type { Dispatch } from "./shell";
export function Ratings({
  courseId,
  data,
  send,
  busy,
}: {
  courseId: number;
  data: Opinions;
  send: Dispatch;
  busy: boolean;
}) {
  const t = useTranslations("@vitnode/course.discover");
  const [rating, rate] = useState(data.mine?.rating ?? 0);
  const [body, edit] = useState(data.mine?.body ?? "");
  const format = useFormatter();
  const save = async (remove: boolean) => {
    try {
      const result = await send({
        type: "rate",
        courseId,
        review: remove ? null : { rating, body },
      });
      if (remove) {
        rate(0);
        edit("");
      }
      toast.success(
        t(result.opinions?.mine?.published === false ? "pending" : "saved"),
      );
    } catch {
      toast.error(t("error"));
    }
  };
  const page = async (n: number) => {
    try {
      await send({ type: "opinions", courseId, page: n });
    } catch {
      toast.error(t("error"));
    }
  };
  return (
    <section className="flex flex-col gap-5 border-t pt-6">
      <h2 className="text-xl font-semibold">{t("ratings")}</h2>
      <div className="grid items-start gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          {data.total > 0 ? (
            <div className="flex items-center gap-6">
              <div className="grid shrink-0 gap-1">
                <span className="text-4xl font-semibold tabular-nums">
                  {format.number(data.average, {
                    maximumFractionDigits: 1,
                    minimumFractionDigits: 1,
                  })}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t("count", { n: data.total })}
                </span>
              </div>
              <div className="flex-1">
                {[5, 4, 3, 2, 1].map(n => (
                  <div
                    key={n}
                    className="flex items-center gap-2 text-sm tabular-nums"
                  >
                    {n}
                    <StarIcon
                      className="text-amber-500"
                      aria-hidden
                      weight="fill"
                    />
                    <progress
                      className="accent-primary h-2 min-w-0 flex-1"
                      max={data.total}
                      value={data.distribution[n - 1]}
                      aria-label={t("stars", { n })}
                    />
                    {data.distribution[n - 1]}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground">{t("empty")}</p>
          )}
          {data.canRate && (
            <div className="grid gap-3">
              <fieldset>
                <legend className="text-sm font-medium">{t("your")}</legend>
                <div className="flex">
                  {[1, 2, 3, 4, 5].map(n => (
                    <Button
                      key={n}
                      variant="ghost"
                      className="size-10 p-1"
                      aria-pressed={n === rating}
                      aria-label={t("stars", { n })}
                      onClick={() => rate(n)}
                    >
                      <StarIcon
                        className="size-6 text-amber-500"
                        aria-hidden
                        weight={n <= rating ? "fill" : "regular"}
                      />
                    </Button>
                  ))}
                </div>
              </fieldset>
              <Textarea
                value={body}
                maxLength={2000}
                onChange={event => edit(event.currentTarget.value)}
                aria-label={t("thoughts")}
                placeholder={t("thoughts")}
              />
              {data.mine?.published === false && (
                <p role="status">{t("pending")}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy || !rating}
                  onClick={() => void save(false)}
                >
                  {t(data.mine ? "update" : "post")}
                </Button>
                {data.mine && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => void save(true)}
                  >
                    {t("remove")}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-4 divide-y">
          {data.entries.map((entry, i) => (
            <article
              className="grid gap-2 pb-4"
              key={entry.updatedAt + String(i)}
            >
              <header className="flex flex-wrap items-center gap-2 text-sm">
                <strong>{entry.name}</strong>
                <time
                  className="text-muted-foreground"
                  dateTime={entry.updatedAt}
                >
                  {format.dateTime(new Date(entry.updatedAt), {
                    dateStyle: "medium",
                  })}
                </time>
                <span className="ms-auto flex items-center gap-1">
                  <StarIcon
                    className="text-amber-500"
                    weight="fill"
                    aria-hidden
                  />
                  {entry.rating}/5
                </span>
              </header>
              {!!entry.body && (
                <p className="wrap-anywhere whitespace-pre-wrap">
                  {entry.body}
                </p>
              )}
            </article>
          ))}
          <div className="flex gap-2">
            {data.page > 1 && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void page(data.page - 1)}
              >
                {t("prev")}
              </Button>
            )}
            {data.more && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void page(data.page + 1)}
              >
                {t("next")}
              </Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
