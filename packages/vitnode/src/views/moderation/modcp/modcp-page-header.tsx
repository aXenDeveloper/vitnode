export const ModcpPageHeader = ({
  description,
  title,
}: {
  description: string;
  title: string;
}) => (
  <header className="flex flex-col gap-1">
    <h1 className="text-foreground text-2xl font-semibold tracking-tight text-balance md:text-3xl">
      {title}
    </h1>
    <p className="text-muted-foreground leading-relaxed text-pretty">
      {description}
    </p>
  </header>
);
