import { BellRingingIcon } from "@phosphor-icons/react/ssr";
import { useMutation } from "@tanstack/react-query";
import { manifest } from "@vitnode/api/manifest";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { fetcherClient } from "@/lib/fetcher-client";

type TestPushResult = "expired" | "not_on" | "sent";

const sendTestPushInBrowser = async (): Promise<TestPushResult> => {
  const response = await fetcherClient({
    plugin: manifest.id,
    method: "post",
    module: "admin/debug",
    options: { credentials: "include" },
    path: "/send-test-push",
  });
  if (response.status === 404) return "not_on";
  if (!response.ok) throw new Error(`Test push answered ${response.status}.`);

  return (await response.json()).sent > 0 ? "sent" : "expired";
};

/**
 * Debug Panel → Services → Push: sends a test push to the administrator's
 * own browser, which must have push turned on in Settings → Notifications.
 */
export const TestPushAction = () => {
  const t = useTranslations("admin.system.integrations.push.test");
  const tErrors = useTranslations("core.global.errors");
  const mutation = useMutation({
    mutationFn: sendTestPushInBrowser,
    onError: () => {
      toast.error(tErrors("title"), {
        description: tErrors("internal_server_error"),
      });
    },
    onSuccess: result => {
      if (result === "sent") {
        toast.success(t("sent"), { description: t("sent_desc") });

        return;
      }
      toast.error(t(result), { description: t(`${result}_desc`) });
    },
  });

  return (
    <Button
      isLoading={mutation.isPending}
      onClick={() => {
        mutation.mutate();
      }}
      size="sm"
      variant="outline"
    >
      <BellRingingIcon aria-hidden weight="duotone" />
      {t("label")}
    </Button>
  );
};
