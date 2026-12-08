import { LegalRecordsPanel } from "@/tanstack/legal/records-panel";
import { defineAuthenticatedRoute } from "@/tanstack/plugin-routes";
import { myLegalRecordsQueryOptions } from "@/views/legal/legal-query";

const LegalSettingsPage = () => <LegalRecordsPanel />;

export const route = defineAuthenticatedRoute<undefined>({
  load: async ({ context }) => {
    await context.queryClient.query(myLegalRecordsQueryOptions(context.locale));
  },
  head: ({ t }) => ({
    title: `${t("core.legal.records.title")} - ${t("core.auth.settings.title")}`,
  }),
});

export default LegalSettingsPage;
