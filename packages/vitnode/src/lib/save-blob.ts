/** Attached downloads release the URL on the next task. Detached links keep it for one second. Browser-only. */
export const saveBlob = (
  blob: Blob,
  fileName: string,
  mode: "attached" | "detached" = "detached",
) => {
  const link = document.createElement("a");
  link.download = fileName;
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    if (mode === "attached") document.body.append(link);
    link.click();
  } finally {
    if (mode === "attached") link.remove();
    setTimeout(() => URL.revokeObjectURL(url), mode === "attached" ? 0 : 1000);
  }
};
