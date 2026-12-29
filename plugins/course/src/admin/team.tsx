import {
  MagnifyingGlassIcon,
  UserMinusIcon,
  UserPlusIcon,
} from "@phosphor-icons/react/ssr";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { Alert } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { TeachingRole } from "@/contracts";

import { admin, instructor } from "@/client";

import { Choice, Text, useBuilder } from "./fields";

const roles = ["teacher", "editor", "grader"] as const;

export const Team = ({
  courseId,
  instructorId,
}: {
  courseId: number;
  instructorId?: number;
}) => {
  const t = useTranslations("@vitnode/course.instructors");
  const labels = useBuilder();
  const request = instructorId ? instructor : admin;
  const cache = useQueryClient();
  const key = ["@vitnode/course", "team", instructorId ?? "admin", courseId];
  const members = useQuery({
    queryKey: key,
    queryFn: async () => request({ type: "team", courseId }),
    retry: false,
    gcTime: 0,
  });
  const [name, setName] = useState("");
  const [term, search] = useState("");
  const [role, setRole] = useState<TeachingRole>("teacher");
  const results = useQuery({
    queryKey: [...key, term],
    queryFn: async () => request({ type: "findMember", courseId, query: term }),
    enabled: term.length >= 2,
    retry: false,
    gcTime: 0,
  });
  const update = useMutation({
    mutationFn: async ({
      userId,
      role: next,
    }: {
      userId: number;
      role: TeachingRole | null;
    }) => request({ type: "assignInstructor", courseId, userId, role: next }),
    onSuccess: data => {
      cache.setQueryData(key, data);
      setName("");
      search("");
      toast.success(t("updated"), {
        description: labels("title") + " #" + String(courseId),
      });
    },
    onError: () =>
      toast.error(labels("error"), { description: labels("errorDesc") }),
  });
  const assigned = new Set(members.data?.team?.map(person => person.userId));
  const matches = results.data?.matches?.filter(
    person => !assigned.has(person.userId) && person.userId !== instructorId,
  );
  return (
    <section className="bg-card text-card-foreground flex min-w-0 flex-col gap-4 rounded-xl border p-4 sm:p-6">
      <h2 className="text-xl font-semibold text-balance">{t("team")}</h2>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("teamDesc")}
      </p>
      {members.isPending && <Skeleton className="h-20 w-full" />}
      {(members.isError || results.isError) && (
        <Alert variant="warning">{labels("loadError")}</Alert>
      )}
      {members.data?.team?.map(person => (
        <div
          key={person.userId}
          className="flex flex-wrap items-end justify-between gap-3 border-b pb-3"
        >
          <span className="self-center font-medium wrap-anywhere">
            {person.name} · #{person.userId}
          </span>
          {person.role === "owner" ? (
            <span>{t("owner")}</span>
          ) : (
            <div
              className="flex flex-wrap items-end gap-3"
              inert={update.isPending}
            >
              <Choice<TeachingRole>
                value={person.role}
                label={t("role")}
                options={roles.map(r => [r, t(r)])}
                onChange={next =>
                  update.mutate({ userId: person.userId, role: next })
                }
              />
              <ConfirmActionAlertDialog
                title={t("removeTitle", { name: person.name })}
                description={t("removeDesc")}
                textSubmit={t("remove")}
                onSubmit={({ onClose }) => {
                  onClose();
                  update.mutate({ userId: person.userId, role: null });
                }}
              >
                <Button variant="destructive">
                  <UserMinusIcon aria-hidden weight="duotone" />
                  {t("remove")}
                </Button>
              </ConfirmActionAlertDialog>
            </div>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-3">
        <Text
          label={t("search")}
          maxLength={64}
          value={name}
          onChange={next => {
            setName(next);
            search("");
          }}
        />
        <Choice<TeachingRole>
          label={t("role")}
          options={roles.map(r => [r, t(r)])}
          value={role}
          onChange={setRole}
        />
        <Button
          type="button"
          disabled={name.trim().length < 2}
          isLoading={results.isFetching}
          onClick={() => search(name.trim())}
        >
          <MagnifyingGlassIcon aria-hidden weight="duotone" />
          {t("searchButton")}
        </Button>
      </div>
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t(`${role}Help`)}
      </p>
      {matches?.length === 0 && <p>{t("noMatches")}</p>}
      {matches?.map(person => (
        <div
          key={person.userId}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {person.name} · #{person.userId}
          </span>
          <Button
            disabled={update.isPending}
            onClick={() => update.mutate({ userId: person.userId, role })}
          >
            <UserPlusIcon aria-hidden weight="duotone" />
            {t("add")}
          </Button>
        </div>
      ))}
    </section>
  );
};
