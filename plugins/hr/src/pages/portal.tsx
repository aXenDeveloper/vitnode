import {
  CaretLeftIcon,
  CaretRightIcon,
  CalendarBlankIcon,
  CalendarDotsIcon,
  ArrowsLeftRightIcon,
  HouseIcon,
  UserIcon,
  UsersThreeIcon,
  ChartBarIcon,
  TrayIcon,
  GearSixIcon,
  GiftIcon,
  ArrowClockwiseIcon,
  LockKeyIcon,
  FirstAidKitIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { ButtonGroup } from "@vitnode/core/components/ui/button-group";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
  EmptyDescription,
} from "@vitnode/core/components/ui/empty";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@vitnode/core/components/ui/tabs";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { useRef, useState, lazy, Suspense } from "react";
import { toast } from "sonner";
import { useLocale } from "use-intl";

import type { View, Command } from "../model";

import { monthOffset, monthOf, local } from "../calendar";
import { manifest } from "../manifest.gen";
import { Extras, Reports } from "./extras";
import { Home } from "./home";
import { Requests, Swaps } from "./requests";
import { Roster } from "./roster";
import { FormError, Busy, useText } from "./shared";
const Settings = lazy(async () => import("./settings"));

type Mode = "team" | "me" | "admin";
const read = async (r: Response): Promise<View> => {
  if (!r.ok) {
    const body = (await r.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      r.status === 403 || r.status === 401
        ? "denied"
        : (body?.error ?? "failed"),
    );
  }
  return (await r.json()) as View;
};
export const Portal = ({ mode }: { mode: Mode }) => {
  const t = useText(),
    locale = useLocale(),
    admin = mode === "admin",
    manage = mode !== "me";
  const [month, setMonth] = useState(() => monthOf(local("Europe/Warsaw"))),
    [ward, setWard] = useState<string>(),
    [tab, setTab] = useState("home"),
    [focus, setFocus] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const go = (next: string, id = "") => {
    setError("");
    setFocus(id);
    setTab(next);
  };
  const module = admin ? "admin" : "workforce";
  const body = { month, ward, team: manage };
  const query = useQuery({
    queryKey: ["hr", mode, month, ward],
    queryFn: async () =>
      read(
        await fetcher({
          plugin: manifest.id,
          module,
          path: "/view",
          method: "post",
          args: { body },
        }),
      ),
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: "always",
    enabled: !!month,
  });
  const s = query.data;
  const message = (code: string) =>
    (
      {
        denied: t(
          "Brak dostępu. Sprawdź konto i przypisanie do oddziału.",
          "Access denied. Check your account and team assignment.",
        ),
        gap: t(
          "Uzupełnij braki w obsadzie przed publikacją.",
          "Resolve staffing gaps before publishing.",
        ),
        stale: t(
          "Grafik został zmieniony. Sprawdź aktualne dane i ponów akcję.",
          "The roster changed. Review the refreshed data and retry.",
        ),
        rest: t(
          "Sprawdź odpoczynek, limity, kwalifikacje i kolizje zmian.",
          "Check rest, hours, qualifications and shift conflicts.",
        ),
        balance: t(
          "Brak dostępnego salda. Sprawdź przydział w kadrach.",
          "Insufficient balance. Check your allowance with HR.",
        ),
        deadline: t(
          "Termin minął. Wybierz inny okres.",
          "Deadline passed. Choose another period.",
        ),
        overlap: t(
          "Termin koliduje z innym wpisem.",
          "These dates overlap another entry.",
        ),
        duplicate: t(
          "Powtórzony numer, konto lub zaproszenie.",
          "Duplicate number, account or invitation.",
        ),
        hours: t(
          "Sprawdź liczbę godzin i opublikowany grafik.",
          "Check hours and published shifts.",
        ),
        unit: t(
          "Zachowaj jednostkę z pierwszego wniosku w roku.",
          "Use the same unit as your first request this year.",
        ),
        closed: t(
          "Okres lub dyżur jest już rozliczony.",
          "This period or shift has been settled.",
        ),
        dates: t(
          "Sprawdź daty i wybrany miesiąc.",
          "Check dates and selected month.",
        ),
        account: t("Sprawdź identyfikator konta.", "Check the account ID."),
        reason: t("Podaj powód decyzji.", "Enter a reason."),
        missing: t(
          "Brak zmiany w grafiku źródłowym.",
          "No matching shift in the source roster.",
        ),
        full: t("Limit zapisów został osiągnięty.", "All places are taken."),
      } as Record<string, string>
    )[code] ??
    t(
      "Nie udało się wykonać operacji. Sprawdź dane i spróbuj ponownie.",
      "Check the fields and try again.",
    );
  const run = async (action: Command) => {
    if (!s || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await read(
        await fetcher({
          plugin: manifest.id,
          module,
          path: "/change",
          method: "post",
          args: {
            body: {
              ...body,
              ward: ward ?? s.wards[0]?.id,
              revision: s.revision,
              action,
            },
          },
        }),
      );
      if (!("preview" in action && action.preview)) {
        await query.refetch();
        if (action.type !== "export")
          toast.success(t("Zmiany zapisane", "Changes saved"), {
            description: month,
          });
      }
      return result;
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setError(message(code));
      toast.error(message(code));
      if (code === "stale") await query.refetch();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  if (!s || query.error?.message === "denied") {
    if (query.isPending) return <Loading />;
    const denied = query.error?.message === "denied";
    return (
      <Empty role="alert">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LockKeyIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>
            {denied
              ? t("Brak dostępu do zespołu", "Team access required")
              : t("Nie udało się wczytać grafiku", "Could not load the roster")}
          </EmptyTitle>
          <EmptyDescription>
            {message(query.error?.message ?? "")}
          </EmptyDescription>
        </EmptyHeader>
        {!denied && (
          <Button
            variant="outline"
            onClick={async () => query.refetch()}
            isLoading={query.isFetching}
          >
            <ArrowClockwiseIcon aria-hidden />
            {t("Spróbuj ponownie", "Retry")}
          </Button>
        )}
      </Empty>
    );
  }
  const w = s.wards.find(x => x.id === ward) ?? s.wards[0],
    m = s.months[month];
  const data = { s, m, month, w, manage, run, go };
  const tabs = [
    [
      "home",
      manage ? t("Mój oddział", "Overview") : t("Moja praca", "My work"),
    ],
    ["roster", t("Grafik", "Roster")],
    ["leave", t("Wnioski", "Requests")],
    ["swaps", t("Zastępstwa", "Cover & swaps")],
    ...(manage ? [["reports", t("Rozliczenie", "Timesheets")]] : []),
    ...(s.settings.spots ||
    s.settings.options.length ||
    s.settings.locations.length
      ? [["extras", t("Usługi", "Services")]]
      : []),
    ...(admin
      ? [
          ["people", t("Pracownicy", "Employees")],
          ["settings", t("Ustawienia", "Settings")],
        ]
      : []),
  ];
  const path = locale === "pl" ? "/pl/hr" : "/hr";

  const pending = s.leaves.filter(l =>
    ["pending", "second", "cancel"].includes(l.status),
  ).length;
  return (
    <div className="hr-app text-foreground @container mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-5 p-3 text-sm sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <div className="bg-primary/10 text-primary grid size-11 shrink-0 place-items-center rounded-xl">
            {manage ? (
              <FirstAidKitIcon size={26} weight="duotone" aria-hidden />
            ) : (
              <CalendarDotsIcon size={26} weight="duotone" aria-hidden />
            )}
          </div>
          <div>
            <p className="text-muted-foreground text-sm">
              {admin
                ? "HR · AdminCP"
                : manage
                  ? t("Panel oddziałowej", "Team workspace")
                  : t("Panel pracownika", "Employee portal")}
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">
              {w?.name ?? t("Zacznij od oddziału", "Create your first team")}
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          {s.wards.length > 1 && (
            <NativeSelect
              aria-label={t("Oddział", "Team")}
              value={w.id}
              disabled={busy}
              onChange={e => setWard(e.target.value)}
            >
              {s.wards.map(x => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </NativeSelect>
          )}
          <ButtonGroup className="max-sm:flex-1">
            <Button
              variant="outline"
              size="icon"
              disabled={busy || month === "2000-01"}
              aria-label={t("Poprzedni miesiąc", "Previous month")}
              onClick={() => setMonth(monthOffset(month, -1))}
            >
              <CaretLeftIcon aria-hidden />
            </Button>
            <Label className="bg-card text-card-foreground focus-within:ring-ring relative flex-1 justify-center gap-2 border px-3 shadow-xs focus-within:ring-2">
              <CalendarBlankIcon weight="duotone" aria-hidden size={17} />
              <span className="min-w-0 truncate font-medium capitalize">
                {new Date(month + "-01T12:00Z").toLocaleDateString(locale, {
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                })}
              </span>
              <Input
                className="absolute inset-0 size-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                type="month"
                min="2000-01"
                max="2099-12"
                aria-label={t("Miesiąc", "Month")}
                disabled={busy}
                value={month}
                onChange={e => {
                  if (e.target.value && e.target.validity.valid)
                    setMonth(e.target.value);
                }}
              />
            </Label>
            <Button
              variant="outline"
              size="icon"
              disabled={busy || month === "2099-12"}
              aria-label={t("Następny miesiąc", "Next month")}
              onClick={() => setMonth(monthOffset(month, 1))}
            >
              <CaretRightIcon aria-hidden />
            </Button>
          </ButtonGroup>
          {!admin && s.actor.teams.length > 0 && (
            <a
              href={manage ? path : path + "/team"}
              className={buttonVariants({
                variant: "outline",
                className: "max-sm:size-10 max-sm:px-0",
              })}
            >
              {manage ? (
                <UserIcon weight="duotone" aria-hidden />
              ) : (
                <UsersThreeIcon weight="duotone" aria-hidden />
              )}
              <span className="max-sm:sr-only">
                {manage
                  ? t("Mój profil", "My schedule")
                  : t("Mój zespół", "My team")}
              </span>
            </a>
          )}
        </div>
      </header>
      <Tabs value={tab} onValueChange={v => go(String(v))} className="gap-5">
        {w && (
          <div className="min-w-0 border-b print:hidden">
            <TabsList variant="line" aria-label="HR">
              {tabs.map(([k, label]) => {
                const Icon = icons[k as keyof typeof icons];
                return (
                  <TabsTrigger key={k} value={k} disabled={busy}>
                    <Icon aria-hidden weight="duotone" />
                    {label}
                    {k === "leave" && pending > 0 && (
                      <Badge variant="secondary">{pending}</Badge>
                    )}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>
        )}
        {(error || query.error) && (
          <Alert variant="warning">
            <AlertDescription>
              {error || message(query.error?.message ?? "")}
            </AlertDescription>
          </Alert>
        )}
        <TabsContent value={tab} key={tab} className="min-w-0">
          <fieldset
            disabled={busy}
            key={month + w?.id + tab}
            className="hr-page flex min-w-0 flex-col gap-4"
          >
            <Busy.Provider value={busy}>
              <FormError.Provider value={error}>
                <Suspense fallback={<Loading />}>
                  {!w || tab === "settings" || tab === "people" ? (
                    <Settings {...data} people={tab === "people"} />
                  ) : tab === "home" ? (
                    <Home {...data} />
                  ) : tab === "roster" ? (
                    <Roster {...data} focus={focus} />
                  ) : tab === "leave" ? (
                    <Requests {...data} focus={focus} />
                  ) : tab === "swaps" ? (
                    <Swaps {...data} focus={focus} />
                  ) : tab === "reports" ? (
                    <Reports {...data} />
                  ) : (
                    <Extras {...data} />
                  )}
                </Suspense>
              </FormError.Provider>
            </Busy.Provider>
          </fieldset>
        </TabsContent>
      </Tabs>
    </div>
  );
};
const icons = {
  home: HouseIcon,
  roster: CalendarDotsIcon,
  leave: TrayIcon,
  swaps: ArrowsLeftRightIcon,
  reports: ChartBarIcon,
  extras: GiftIcon,
  people: UsersThreeIcon,
  settings: GearSixIcon,
};
const Loading = () => (
  <div
    aria-busy="true"
    className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-4"
  >
    <Skeleton className="h-14 w-60" />
    <Skeleton className="h-10 w-full" />
    <div className="grid gap-3 sm:grid-cols-3">
      {["a", "b", "c"].map(i => (
        <Skeleton key={i} className="h-36" />
      ))}
    </div>
    <Skeleton className="h-80 w-full" />
  </div>
);
