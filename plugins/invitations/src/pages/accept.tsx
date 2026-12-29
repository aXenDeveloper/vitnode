import {
  ArrowRightIcon,
  CheckCircleIcon,
  EnvelopeSimpleOpenIcon,
  SignInIcon,
  UserPlusIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { Button, buttonVariants } from "@vitnode/core/components/ui/button";
import { Card, CardPanel, CardFooter } from "@vitnode/core/components/ui/card";
import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import { definePluginRoute } from "@vitnode/core/routing";
import {
  sessionQueryOptions,
  useSessionQuery,
} from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";

import { manifest } from "@/manifest.gen";

const STORAGE = "vitnode:invitation";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

// Bridge a single login or registration in the same tab, without ever
// appending the secret to returnTo, server logs, referrers or query keys.
const remember = (token?: string) => {
  try {
    if (!token) sessionStorage.removeItem(STORAGE);
    else
      sessionStorage.setItem(
        STORAGE,
        token + "." + String(Date.now() + 30 * 60_000),
      );
  } catch {
    // Private browsing may disable storage. Reopen the original link after sign-in.
  }
};

const readToken = () => {
  const hash = window.location.hash.slice(1);
  if (hash) return TOKEN.test(hash) ? hash : "";
  try {
    const [saved, until] = (sessionStorage.getItem(STORAGE) ?? "").split(".");
    if (saved && TOKEN.test(saved) && Number(until) > Date.now()) return saved;
  } catch {
    return "";
  }
  return "";
};

const AcceptInvitation = () => {
  const t = useTranslations("@vitnode/invitations.claim");
  const session = useSessionQuery();
  const user = session.data?.user;
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>();
  const [status, setStatus] = useState<
    "idle" | "pending" | "done" | "unavailable" | "existing" | "retry"
  >("idle");

  useEffect(() => {
    const update = () => {
      setToken(readToken());
      setStatus("idle");
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  const accept = async () => {
    if (!token || !user || status === "pending") return;
    setStatus("pending");
    try {
      const response = await fetcher({
        plugin: manifest.id,
        module: "invitations",
        method: "post",
        path: "/accept",
        args: { body: { token } },
      });
      if (!response.ok) {
        setStatus(
          response.status === 409
            ? "existing"
            : response.status >= 500
              ? "retry"
              : "unavailable",
        );
        return;
      }
      remember();
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
      setStatus("done");
      await queryClient.invalidateQueries({
        queryKey: sessionQueryOptions().queryKey,
      });
    } catch {
      setStatus("retry");
    }
  };
  if (token === undefined || session.isPending)
    return <Skeleton className="mx-auto my-12 h-52 w-full max-w-md" />;
  const done = status === "done";
  const issue = !token
    ? "unavailable"
    : session.isError
      ? "retry"
      : status === "existing" || status === "unavailable" || status === "retry"
        ? status
        : null;

  return (
    <div className="mx-auto my-12 max-w-lg px-4">
      <Card variant="secondary">
        <CardPanel className="flex flex-col items-center gap-3 p-6 text-center">
          {done ? (
            <CheckCircleIcon
              className="text-success size-10"
              aria-hidden
              weight="duotone"
            />
          ) : (
            <EnvelopeSimpleOpenIcon
              className="size-10"
              aria-hidden
              weight="duotone"
            />
          )}
          <h1 className="text-xl font-semibold text-balance">
            {t(done ? "success" : "title")}
          </h1>
          <p
            className="text-muted-foreground leading-relaxed text-pretty"
            role={issue ? "alert" : "status"}
          >
            {issue
              ? t(issue)
              : done
                ? t("done")
                : user
                  ? t("member", { name: user.name })
                  : t("guest")}
          </p>
        </CardPanel>
        <CardFooter className="justify-center">
          {done || !token || issue === "existing" || issue === "unavailable" ? (
            <HrefLink className={buttonVariants()} href="/">
              <ArrowRightIcon aria-hidden />
              {t("home")}
            </HrefLink>
          ) : user ? (
            <Button isLoading={status === "pending"} onClick={accept}>
              <CheckCircleIcon aria-hidden weight="duotone" />
              {t("accept")}
            </Button>
          ) : (
            <>
              <HrefLink
                href="/register?returnTo=%2Finvite"
                onClick={() => remember(token)}
                className={buttonVariants()}
              >
                <UserPlusIcon aria-hidden weight="duotone" />
                {t("register")}
              </HrefLink>
              <HrefLink
                href="/login?returnTo=%2Finvite"
                onClick={() => remember(token)}
                className={buttonVariants({ variant: "outline" })}
              >
                <SignInIcon aria-hidden weight="duotone" />
                {t("login")}
              </HrefLink>
            </>
          )}
        </CardFooter>
      </Card>
    </div>
  );
};

export const route = definePluginRoute({
  head: () => ({ robots: "noindex, nofollow" }),
});
export default AcceptInvitation;
