import type { z } from "zod";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@vitnode/core/components/ui/button";
import { Input } from "@vitnode/core/components/ui/input";
import { KanbanBoard } from "@vitnode/core/components/ui/kanban-board";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { useFormatter, useTranslations } from "use-intl";

import {
  type action,
  createTicket,
  department,
  inbox,
  priority,
  thread,
  ticket,
} from "../contract";
import { manifest } from "../manifest.gen";

const api = { plugin: manifest.id, module: "tickets" } as const;
const field = "w-full rounded-lg border bg-background p-2 text-sm";
const strings = "@vitnode/support.inbox";

export function Workspace({ staff }: { staff: boolean }) {
  const t = useTranslations(strings);
  const session = useSessionQuery();
  if (session.isPending) return <Skeleton className="h-52 w-full" />;
  if (!session.data?.user) return <p className="p-6">{t("signIn")}</p>;

  return (
    <Desk
      key={session.data.user.id}
      staff={staff}
      member={session.data.user.id}
    />
  );
}

function Desk({ staff, member }: { staff: boolean; member: number }) {
  const t = useTranslations(strings);
  const formatter = useFormatter();
  const client = useQueryClient();
  const detailRef = React.useRef<HTMLElement>(null);
  const [selected, select] = React.useState<number>();
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState("all");
  const [before, setBefore] = React.useState<string>();
  const key = [manifest.id, member, staff] as const;
  const list = useQuery({
    queryKey: [...key, "queue", before],
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const result = await fetcher({
        ...api,
        method: "get",
        path: "/",
        args: {
          query: { ...(staff ? { staff: "true" as const } : {}), before },
        },
      });
      if (!result.ok) throw new Error("Cannot read tickets");

      return inbox.parse(await result.json());
    },
  });
  const current = list.data?.tickets.find(item => item.id === selected);
  const add = useMutation({
    mutationFn: async (body: z.infer<typeof createTicket>) => {
      const result = await fetcher({
        ...api,
        method: "post",
        path: "/",
        args: { body },
      });
      if (result.status !== 200) throw new Error("Cannot create ticket");

      return await result.json();
    },
    onSuccess: async result => {
      setBefore(undefined);
      setFilter("all");
      setSearch("");
      select(result.id);
      await client.invalidateQueries({ queryKey: key });
    },
  });
  const move = useMutation({
    mutationFn: async ({
      id,
      version,
      type,
    }: {
      id: number;
      version: number;
      type: "close" | "reopen";
    }) => {
      const result = await fetcher({
        ...api,
        method: "post",
        path: "/change",
        args: { body: { id, version, staff, action: { type } } },
      });
      if (!result.ok) throw new Error("Cannot move ticket");
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: key });
    },
  });
  if (list.isPending) return <Skeleton className="h-64 w-full" />;
  if (list.isError)
    return (
      <p role="alert" className="p-4">
        {t("error")}
      </p>
    );
  const { tickets, departments } = list.data;
  const rows = tickets.filter(
    item =>
      (filter === "all" ||
        (filter === "mine" && item.mine) ||
        (filter === "unassigned" && !item.assigned) ||
        (filter === "late" && item.overdue) ||
        item.status === filter) &&
      (item.subject.toLowerCase().includes(search.toLowerCase()) ||
        String(item.id) === search),
  );

  const renderTicket = (item: (typeof rows)[number]) => (
    <button
      type="button"
      className="hover:bg-muted aria-pressed:bg-secondary flex w-full flex-col gap-1 rounded-lg p-3 text-start"
      key={item.id}
      aria-pressed={selected === item.id}
      onClick={() => {
        select(item.id);
        if (staff) detailRef.current?.focus();
      }}
    >
      <span className="text-muted-foreground text-xs">
        #{item.id} · {t(item.department)} ·{" "}
        {formatter.dateTime(new Date(item.updatedAt), {
          dateStyle: "short",
        })}
      </span>
      <span className="line-clamp-2 font-medium wrap-anywhere">
        {item.subject}
      </span>
      <span className="text-sm">
        {staff ? t(item.priority) : t(item.status)}{" "}
        {item.overdue && (
          <span className="text-destructive">· {t("late")}</span>
        )}
      </span>
    </button>
  );

  return (
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">
          {staff ? t("team") : t("title")}
        </h1>
        {!staff && departments.length > 0 && (
          <Button onClick={() => select(undefined)}>{t("compose")}</Button>
        )}
      </header>
      <div
        className={
          staff
            ? "grid min-w-0 gap-5"
            : "grid gap-5 md:grid-cols-[20rem_minmax(0,1fr)]"
        }
      >
        <aside className="min-w-0 space-y-3">
          <div
            className={
              staff ? "grid gap-3 sm:grid-cols-[1fr_16rem]" : "grid gap-3"
            }
          >
            <Input
              type="search"
              aria-label={t("search")}
              placeholder={t("search")}
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
            <select
              aria-label={t("filter")}
              className={field}
              value={filter}
              onChange={event => setFilter(event.target.value)}
            >
              {(
                [
                  "all",
                  "new",
                  "staff",
                  "customer",
                  "closed",
                  "late",
                  "mine",
                  "unassigned",
                ] as const
              )
                .filter(
                  value =>
                    staff || (value !== "mine" && value !== "unassigned"),
                )
                .map(value => (
                  <option key={value} value={value}>
                    {t(value)}
                  </option>
                ))}
            </select>
          </div>
          {staff ? (
            <KanbanBoard
              label={t("team")}
              className="max-h-[55vh]"
              columns={ticket.shape.status.options.map(id => ({
                id,
                label: t(id),
              }))}
              items={rows}
              getKey={item => item.id}
              getColumn={item => item.status}
              renderCard={renderTicket}
              empty={t("empty")}
              disabled={move.isPending}
              moveLabel={(item, destination) => {
                if (!item.version) return;
                if (destination === "closed") return t("close");
                if (item.status === "closed" && destination === "staff")
                  return t("reopen");
              }}
              onMove={(item, destination) => {
                if (item.version)
                  move.mutate({
                    id: item.id,
                    version: item.version,
                    type: destination === "closed" ? "close" : "reopen",
                  });
              }}
            />
          ) : (
            <div className="max-h-80 divide-y overflow-y-auto rounded-xl border md:max-h-[65vh]">
              {!rows.length && (
                <p className="text-muted-foreground p-4 text-sm">
                  {t("empty")}
                </p>
              )}
              {rows.map(renderTicket)}
            </div>
          )}
          {move.isError && <p role="alert">{t("error")}</p>}
          <div className="flex gap-2">
            {before && (
              <Button variant="outline" onClick={() => setBefore(undefined)}>
                {t("latest")}
              </Button>
            )}
            {tickets.length === 50 && (
              <Button
                variant="outline"
                onClick={() => setBefore(String(tickets.at(-1)?.id))}
              >
                {t("older")}
              </Button>
            )}
          </div>
        </aside>
        <section
          ref={detailRef}
          tabIndex={staff ? -1 : undefined}
          className="bg-card min-w-0 space-y-4 rounded-xl border p-5"
        >
          {current ? (
            <Conversation
              key={current.id}
              item={current}
              member={member}
              staff={staff}
            />
          ) : staff ? (
            <p>{t("choose")}</p>
          ) : departments.length === 0 ? (
            <p>{t("restricted")}</p>
          ) : (
            <form
              method="post"
              className="grid gap-4"
              onSubmit={event => {
                event.preventDefault();
                const data = Object.fromEntries(
                  new FormData(event.currentTarget),
                );
                const parsed = createTicket.safeParse(data);
                if (parsed.success) add.mutate(parsed.data);
              }}
            >
              <h2 className="text-xl font-semibold">{t("compose")}</h2>
              <label>
                {t("department")}
                <select className={field} name="department">
                  {department.options
                    .filter(d => departments.includes(d))
                    .map(d => (
                      <option key={d} value={d}>
                        {t(d)}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {t("subject")}
                <Input name="subject" required minLength={3} maxLength={160} />
              </label>
              <label>
                {t("message")}
                <textarea
                  className={field}
                  name="body"
                  required
                  rows={7}
                  maxLength={8000}
                />
              </label>
              {add.isError && <p role="alert">{t("error")}</p>}
              <Button type="submit" disabled={add.isPending}>
                {t("submit")}
              </Button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}

function Conversation({
  item,
  member,
  staff,
}: {
  item: z.infer<typeof inbox>["tickets"][number];
  member: number;
  staff: boolean;
}) {
  const t = useTranslations(strings);
  const format = useFormatter();
  const client = useQueryClient();
  const [body, setBody] = React.useState("");
  const key = [manifest.id, member, staff] as const;
  const details = useQuery({
    queryKey: [...key, "thread", item.id],
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const result = await fetcher({
        ...api,
        method: "get",
        path: "/thread",
        args: {
          query: {
            id: String(item.id),
            ...(staff ? { staff: "true" as const } : {}),
          },
        },
      });
      if (!result.ok) throw new Error("Cannot open ticket");

      return thread.parse(await result.json());
    },
  });
  const change = useMutation({
    mutationFn: async (value: z.infer<typeof action>) => {
      if (!details.data) throw new Error("Missing version");
      const result = await fetcher({
        ...api,
        method: "post",
        path: "/change",
        args: {
          body: {
            id: item.id,
            version: details.data.version,
            staff,
            action: value,
          },
        },
      });
      if (!result.ok) throw new Error("Cannot update ticket");
    },
    onSuccess: (_, value) => {
      if (value.type === "reply" || value.type === "note") setBody("");
    },
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: key });
    },
  });
  if (details.isPending) return <Skeleton className="h-60 w-full" />;
  if (details.isError) return <p role="alert">{t("error")}</p>;
  const closed = item.status === "closed";

  return (
    <>
      <h2 className="text-xl font-semibold wrap-anywhere">
        #{item.id} · {item.subject}
      </h2>
      <fieldset
        disabled={change.isPending}
        className="flex flex-wrap items-center gap-2"
      >
        <Button
          variant="outline"
          onClick={() => change.mutate({ type: closed ? "reopen" : "close" })}
        >
          {closed ? t("reopen") : t("close")}
        </Button>
        {staff && !closed && (
          <>
            <Button
              variant="secondary"
              disabled={item.assigned && !item.mine}
              onClick={() => change.mutate({ type: "claim" })}
            >
              {item.mine
                ? t("release")
                : item.assigned
                  ? t("assigned")
                  : t("claim")}
            </Button>
            <select
              className="rounded-md border p-2 text-sm"
              aria-label={t("priority")}
              value={item.priority}
              onChange={e =>
                change.mutate({
                  type: "priority",
                  value: priority.parse(e.target.value),
                })
              }
            >
              {priority.options.map(value => (
                <option key={value} value={value}>
                  {t(value)}
                </option>
              ))}
            </select>
          </>
        )}
      </fieldset>
      {details.data.messages.map(message => (
        <article
          key={message.id}
          className={
            message.internal
              ? "rounded-lg border border-amber-500 p-3"
              : "bg-muted rounded-lg p-3"
          }
        >
          <header className="text-muted-foreground text-xs">
            {message.internal
              ? t("note")
              : message.staff
                ? t("team")
                : t("member")}{" "}
            ·{" "}
            {format.dateTime(new Date(message.createdAt), {
              dateStyle: "short",
              timeStyle: "short",
            })}
          </header>
          <p className="mt-2 wrap-anywhere whitespace-pre-wrap">
            {message.body}
          </p>
        </article>
      ))}
      {change.isError && <p role="alert">{t("error")}</p>}
      {!closed && (
        <fieldset className="space-y-3" disabled={change.isPending}>
          <textarea
            className={field}
            rows={4}
            maxLength={8000}
            value={body}
            placeholder={t("message")}
            aria-label={t("message")}
            onChange={event => setBody(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!body.trim()}
              onClick={() => change.mutate({ type: "reply", body })}
            >
              {t("reply")}
            </Button>
            {staff && (
              <Button
                variant="outline"
                disabled={!body.trim()}
                onClick={() => change.mutate({ type: "note", body })}
              >
                {t("note")}
              </Button>
            )}
          </div>
        </fieldset>
      )}
    </>
  );
}
