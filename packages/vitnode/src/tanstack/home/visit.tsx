import {
  ClockIcon,
  EnvelopeIcon,
  MapPinIcon,
  PhoneIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import type { HomeVisit } from "./content";

import { RouteMessages } from "../i18n/route-messages";
import { VISIT_ID } from "./content";

const linkClassName =
  "hover:text-foreground underline decoration-current/30 underline-offset-4 transition-colors hover:decoration-current";

const Contact = ({
  children,
  icon: Icon,
}: {
  children: React.ReactNode;
  icon: typeof MapPinIcon;
}) => (
  <li className="flex items-start gap-3">
    <Icon
      aria-hidden
      className="text-primary mt-0.5 size-6 shrink-0"
      weight="duotone"
    />
    <span className="min-w-0 wrap-anywhere">{children}</span>
  </li>
);

const VisitContent = ({ address, email, hours = {}, phone }: HomeVisit) => {
  const t = useTranslations("core.home");
  const days = Object.entries(hours);

  return (
    <>
      <div className="flex flex-col gap-5">
        <h2 className="text-foreground text-2xl font-semibold tracking-tight">
          {t("visit")}
        </h2>
        <ul className="text-foreground/80 flex flex-col gap-4 text-lg">
          {address === undefined ? null : (
            <Contact icon={MapPinIcon}>
              <span className="flex flex-col gap-1">
                {address}
                <a
                  className={`${linkClassName} text-muted-foreground w-fit text-sm`}
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {t("directions")}
                </a>
              </span>
            </Contact>
          )}
          {phone === undefined ? null : (
            <Contact icon={PhoneIcon}>
              <a
                className={linkClassName}
                href={`tel:${phone.replaceAll(/[^\d+]/g, "")}`}
              >
                {phone}
              </a>
            </Contact>
          )}
          {email === undefined ? null : (
            <Contact icon={EnvelopeIcon}>
              <a className={linkClassName} href={`mailto:${email}`}>
                {email}
              </a>
            </Contact>
          )}
        </ul>
      </div>
      {days.length === 0 ? null : (
        <div className="flex flex-col gap-3">
          <h3 className="text-foreground flex items-center gap-3 text-lg font-semibold">
            <ClockIcon
              aria-hidden
              className="text-primary size-6"
              weight="duotone"
            />
            {t("hours")}
          </h3>
          <dl className="divide-y">
            {days.map(([day, time]) => (
              <div className="flex justify-between gap-4 py-2.5" key={day}>
                <dt className="text-foreground">{day}</dt>
                <dd className="text-muted-foreground text-end tabular-nums">
                  {time}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </>
  );
};

/**
 * Address with a link to directions, phone, email and opening hours. Renders
 * nothing without any of them.
 *
 * @example
 * ```tsx
 * <Visit address="12 Mill Lane" hours={{ "Mon–Fri": "7:00–18:00" }} />
 * ```
 */
export const Visit = (visit: HomeVisit) =>
  Object.values(visit).every(value => value === undefined) ? null : (
    <section
      className="bg-card grid scroll-mt-24 gap-10 rounded-3xl border p-6 sm:p-10 md:grid-cols-2"
      id={VISIT_ID}
    >
      <RouteMessages inherit namespaces={["core.home"]}>
        <VisitContent {...visit} />
      </RouteMessages>
    </section>
  );
