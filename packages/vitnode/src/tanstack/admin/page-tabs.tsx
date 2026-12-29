import { Tabs, TabsList } from "@/components/ui/tabs";

/** Underlined route tabs. The list alone scrolls when the labels outgrow the page gutter. */
export const AdminPageTabs = ({
  children,
  value,
}: {
  children: React.ReactNode;
  value: string;
}) => (
  <Tabs value={value}>
    <TabsList
      className="data-[orientation=horizontal]:h-11 [&>[role=tab]]:px-0!"
      variant="line"
    >
      {children}
    </TabsList>
  </Tabs>
);
