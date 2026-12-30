import { useFormatter } from "use-intl";

const KB = 1024;

/** "840 kB" or "2.4 MB" in the reader's locale. */
export const useFileSize = () => {
  const format = useFormatter();

  return (bytes: number): string =>
    bytes < KB * KB
      ? format.number(Math.max(1, Math.round(bytes / KB)), {
          style: "unit",
          unit: "kilobyte",
        })
      : format.number(bytes / (KB * KB), {
          maximumFractionDigits: 1,
          style: "unit",
          unit: "megabyte",
        });
};
