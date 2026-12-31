import type { z } from "zod";

import { useTranslations } from "use-intl";

import type { AutoFormTab, ItemAutoFormProps } from "./auto-form";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsPanels,
  TabsTrigger,
} from "../ui/tabs";

/** The tabbed layout used by AutoForm. All fields stay mounted for final validation. */
export const AutoFormTabs = <T extends z.ZodObject<z.ZodRawShape>>({
  active,
  fields,
  invalid,
  onChange,
  renderField,
  tabs,
}: {
  /** Defaults to the first tab. */
  active?: string;
  fields: ItemAutoFormProps<T>[];
  /** Tabs marked for holding a field with a visible error. */
  invalid: ReadonlySet<string>;
  onChange: (tab: string) => void;
  renderField: (item: ItemAutoFormProps<T>) => React.ReactNode;
  tabs: AutoFormTab[];
}) => {
  const t = useTranslations("core.global");

  return (
    <Tabs
      onValueChange={value => {
        onChange(String(value));
      }}
      value={active ?? tabs[0].value}
    >
      <div className="max-w-full overflow-x-auto overscroll-x-contain">
        <TabsList className="min-w-max">
          {tabs.map(tab => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
              {invalid.has(tab.value) && (
                <>
                  <span
                    aria-hidden="true"
                    className="bg-destructive size-1.5 shrink-0 rounded-full"
                  />
                  <span className="sr-only">{t("tab_has_errors")}</span>
                </>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      <TabsPanels>
        {tabs.map(tab => (
          <TabsContent
            className="flex flex-col gap-6"
            data-autoform-tab={tab.value}
            keepMounted
            key={tab.value}
            value={tab.value}
          >
            {fields
              .filter(item => (item.tab ?? tabs[0].value) === tab.value)
              .map(renderField)}
          </TabsContent>
        ))}
      </TabsPanels>
    </Tabs>
  );
};
