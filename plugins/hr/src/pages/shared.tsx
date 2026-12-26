import type { ReactNode, SubmitEvent } from "react";

import { XIcon } from "@phosphor-icons/react/ssr";
import { createContext, useContext, useState, useEffect, useRef } from "react";
import { useLocale } from "use-intl";

import type { View, Month, Command, Ward } from "../model";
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
  "h " +
  String(Math.abs(n) % 60 || "") +
  (n % 60 ? "m" : "");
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
  <label>
    {label}
    {choices ? (
      <select value={value} onChange={e => on(e.target.value)}>
        {choices.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    ) : (
      <input
        type={type}
        required={required}
        min={min}
        max={max}
        value={value}
        onChange={e => on(e.target.value)}
      />
    )}
  </label>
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
  <label className="hr-check">
    <input
      type="checkbox"
      checked={checked}
      onChange={e => on(e.target.checked)}
    />
    {label}
  </label>
);
export const Form = ({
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
}) => {
  const t = useText(),
    error = useContext(FormError),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (await save()) close();
  };
  return (
    <dialog ref={dialog} onCancel={close} aria-label={title}>
      <form method="post" onSubmit={submit}>
        <header>
          <h2>{title}</h2>
          <button
            type="button"
            onClick={close}
            aria-label={t("Zamknij", "Close")}
          >
            <XIcon />
          </button>
        </header>
        {children}
        {error && (
          <p className="hr-warn" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" onClick={close}>
            {t("Anuluj", "Cancel")}
          </button>
          <button type="submit" className="hr-primary">
            {button ?? t("Zapisz zmiany", "Save changes")}
          </button>
        </footer>
      </form>
    </dialog>
  );
};
export const initials = (n: string) =>
  n
    .split(" ")
    .map(x => x[0])
    .slice(0, 2)
    .join("");
export const PersonName = ({ name }: { name: string }) => (
  <span className="hr-person">
    <span>{initials(name)}</span>
    {name}
  </span>
);
export const displayDate = (date: string, locale: string) =>
  new Date(date + "T12:00Z").toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    weekday: "short",
    timeZone: "UTC",
  });
