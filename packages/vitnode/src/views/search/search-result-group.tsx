import React from "react";

/** A labelled group of rows in a search palette. */
export const SearchResultGroup = ({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) => {
  const labelId = React.useId();

  return (
    <div
      aria-labelledby={labelId}
      className="flex flex-col gap-0.5"
      role="group"
    >
      <div
        className="text-muted-foreground px-2 pt-1 pb-1.5 text-xs font-medium"
        id={labelId}
      >
        {label}
      </div>
      {children}
    </div>
  );
};
