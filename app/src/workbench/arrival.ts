// What is said of a sleeper's files while they come.

/** A size in megabytes, to one place, as a file's size is said. */
export const megabytes = (bytes: number): string => (bytes / 1_000_000).toFixed(1);

/** How much has come of how much: in figures for the eye, in words for a reader that speaks, and as parts in a hundred. */
export function arrivalWords(come: number, all: number): { seen: string; said: string; share: number } {
  return {
    seen: `${megabytes(come)} of ${megabytes(all)} MB`,
    said: `${megabytes(come)} of ${megabytes(all)} megabytes`,
    share: all > 0 ? Math.round((100 * Math.min(come, all)) / all) : 0
  };
}
