import { cn } from "cn";

export const AuthStep = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => <div className={cn("flex flex-col gap-6", className)}>{children}</div>;
