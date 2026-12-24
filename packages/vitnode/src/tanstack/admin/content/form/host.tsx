import { useQueryClient } from "@tanstack/react-query";
import React from "react";

import { ContentFormTransportProvider } from "@/views/admin/views/content/form/transport";

import { ContentEditorialHost } from "../editorial/host";
import { contentFormTransport } from "./transport";

export const ContentFormHost = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const queryClient = useQueryClient();
  const transport = React.useMemo(
    () => contentFormTransport(queryClient),
    [queryClient],
  );

  return (
    <ContentFormTransportProvider value={transport}>
      <ContentEditorialHost>{children}</ContentEditorialHost>
    </ContentFormTransportProvider>
  );
};
