import type { ReactNode, SubmitEvent } from "react";

import { CheckIcon } from "@phosphor-icons/react/ssr";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Avatar, AvatarFallback } from "@vitnode/core/components/ui/avatar";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardHeader,
  CardPanel,
  CardContent,
  CardFooter,
} from "@vitnode/core/components/ui/card";
import {
  Dialog,
  DialogTitle,
  DialogContent,
} from "@vitnode/core/components/ui/dialog";
import { Input } from "@vitnode/core/components/ui/input";
import { Label } from "@vitnode/core/components/ui/label";
import { NativeSelect } from "@vitnode/core/components/ui/native-select";
import { Switch } from "@vitnode/core/components/ui/switch";
import { createContext, useContext, useState, useEffect, useId } from "react";
import { useLocale } from "use-intl";

import type { View, Month, Command, Ward } from "../model";
export const Busy = createContext(false);
export const FormError = createContext("");
export function useClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
export const useText = () => {
  const pl = useLocale().startsWith("pl");
  return (a: string, b: string) => (pl ? a : b);
};
export interface Panel {
  s: View;
  w: Ward;
  m: Month;
  month: string;
  manage: boolean;
  run: (cmd: Command) => Promise<View | undefined>;
  go: (tab: string, id?: string) => void;
  focus?: string;
}
export const duration = (n: number) =>
  String(Math.floor(Math.abs(n) / 60)) +
  "h" +
  (n % 60 ? " " + String(Math.abs(n) % 60) + "m" : "");
export const Field = ({
  label,
  value,
  on,
  type = "text",
  required = false,
  choices,
  min,
  max,
}: {
  label: string;
  value: string | number;
  on: (s: string) => void;
  type?: string;
  required?: boolean;
  choices?: string[][];
  min?: string | number;
  max?: string | number;
}) => (
  <Label className="flex-1 flex-col items-stretch gap-2">
    {label}
    {choices ? (
      <NativeSelect
        className="w-full"
        required={required}
        value={value}
        onChange={e => on(e.target.value)}
      >
        {choices.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </NativeSelect>
    ) : (
      <Input
        type={type}
        required={required}
        min={min}
        max={max}
        value={value}
        onChange={e => on(e.target.value)}
      />
    )}
  </Label>
);
export const Toggle = ({
  label,
  checked,
  on,
}: {
  label: string;
  checked: boolean;
  on: (b: boolean) => void;
}) => (
  <Label className="min-h-11 cursor-pointer justify-between gap-3">
    <span>{label}</span>
    <Switch checked={checked} onCheckedChange={on} aria-label={label} />
  </Label>
);
export function Section({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card render={<section />} className={className}>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}
export function Form({
  title,
  close,
  save,
  children,
  button,
}: {
  title: string;
  close: () => void;
  save: () => Promise<unknown>;
  children: ReactNode;
  button?: string;
}) {
  const t = useText(),
    error = useContext(FormError),
    busy = useContext(Busy),
    id = useId();
  const [saving, setSaving] = useState(false);
  const submit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving || busy) return;
    setSaving(true);
    try {
      if (await save()) close();
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open && !busy && !saving) close();
      }}
    >
      <DialogContent
        framed
        showCloseButton
        className="max-h-[calc(100dvh-2rem)] sm:max-w-xl"
      >
        <Card variant="secondary" className="max-h-[calc(100dvh-2rem)] min-h-0">
          <CardHeader className="pe-12">
            <DialogTitle>{title}</DialogTitle>
          </CardHeader>
          <CardPanel className="min-h-0 overflow-y-auto overscroll-contain">
            <form id={id} method="post" onSubmit={submit}>
              <fieldset
                disabled={busy || saving}
                className="hr-form flex min-w-0 flex-col gap-4 p-4"
              >
                {children}
              </fieldset>
            </form>
          </CardPanel>
          <CardFooter className="flex-wrap justify-end">
            {error && (
              <Alert variant="destructive" className="basis-full">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button
              type="button"
              variant="ghost"
              disabled={saving || busy}
              onClick={close}
            >
              {t("Anuluj", "Cancel")}
            </Button>
            <Button type="submit" form={id} isLoading={saving} disabled={busy}>
              <CheckIcon aria-hidden />
              {button ?? t("Zapisz zmiany", "Save changes")}
            </Button>
          </CardFooter>
        </Card>
      </DialogContent>
    </Dialog>
  );
}
export const initials = (n: string) =>
  n
    .split(" ")
    .map(x => x[0])
    .slice(0, 2)
    .join("");
const tones = [
  "bg-primary/10 text-primary",
  "bg-success-soft text-success",
  "bg-warn-soft text-warn",
  "bg-muted text-muted-foreground",
];
export function PersonAvatar({ name }: { name: string }) {
  return (
    <Avatar aria-hidden>
      <AvatarFallback
        className={
          "text-xs font-semibold " +
          tones[(name.charCodeAt(0) || 0) % tones.length]
        }
      >
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
export const PersonName = ({ name }: { name: string }) => (
  <span className="inline-flex min-w-0 items-center gap-2.5 font-medium">
    <PersonAvatar name={name} />
    <span className="wrap-anywhere">{name}</span>
  </span>
);
export const displayDate = (date: string, locale: string) =>
  new Date(date + "T12:00Z").toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    weekday: "short",
    timeZone: "UTC",
  });
