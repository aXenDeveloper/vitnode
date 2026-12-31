import { Spinner } from "@/components/ui/spinner";

/** Covers a media node while its file uploads. */
export const UploadingOverlay = ({ label }: { label: string }) => (
  <span
    className="bg-background/40 absolute inset-0 flex items-center justify-center rounded-md"
    role="status"
  >
    <Spinner />
    <span className="sr-only">{label}</span>
  </span>
);
