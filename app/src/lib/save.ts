// A file handed to the browser to save, in its own way and with its own words: a link to the
// file, clicked once and taken away.

/** How long the file's address is kept after it is offered: long enough for a slow disk to take it. */
const KEPT_MS = 60_000;

export function save(file: Blob, name: string): void {
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), KEPT_MS);
}

/** A file's size in words: "61 MB", "520 kB". */
export function sizeInWords(bytes: number): string {
  if (bytes >= 10e6) return `${Math.round(bytes / 1e6)} MB`;
  if (bytes >= 1e6) return `${(Math.round(bytes / 1e5) / 10).toString()} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} kB`;
}
