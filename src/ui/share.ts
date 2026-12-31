export type ShareResult = "shared" | "cancelled" | "unsupported" | "failed";

export function canShareFile(file: { name: string; type: string }) {
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [new File([new Blob()], file.name, { type: file.type })] });
  } catch {
    return false;
  }
}

export async function shareFile(file: File, title: string): Promise<ShareResult> {
  if (typeof navigator.share !== "function") return "unsupported";
  const data = { files: [file], title };
  try {
    if (typeof navigator.canShare === "function" && !navigator.canShare(data)) return "unsupported";
    await navigator.share(data);
    return "shared";
  } catch (error) {
    if ((error as { name?: string } | undefined)?.name === "AbortError") return "cancelled";
    return "failed";
  }
}
