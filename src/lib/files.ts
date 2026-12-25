/** Saves a file from the page to the phone or laptop. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const backupName = () => `smart-kirana-${new Date().toISOString().slice(0, 10)}.json`;
