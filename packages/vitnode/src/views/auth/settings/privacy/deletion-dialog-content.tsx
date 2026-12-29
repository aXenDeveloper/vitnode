import {
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const DeletionDialogContent = ({
  children,
  description,
  footer,
  icon,
  title,
}: {
  children: React.ReactNode;
  description: string;
  footer: React.ReactNode;
  icon: React.ReactNode;
  title: string;
}) => (
  <AlertDialogContent footer={footer} size="sm">
    <AlertDialogHeader>
      <AlertDialogMedia aria-hidden>{icon}</AlertDialogMedia>
      <AlertDialogTitle>{title}</AlertDialogTitle>
      <AlertDialogDescription>{description}</AlertDialogDescription>
    </AlertDialogHeader>
    {children}
  </AlertDialogContent>
);
