// How a rat's day was spent, in the day's own numbers: for the Sleeper sheet on its bench.

/** How a rat's day was spent: shares of the hours of light and of dark asleep, and of the sleep in REM. */
export interface DayShares {
  light: number;
  dark: number;
  rem: number;
}

/** The shares of a day: of the epochs of light and of dark, those asleep; of those asleep, those in REM. */
export function dayShares(stages: ArrayLike<number>, light: ArrayLike<number>, nrem: number, rem: number): DayShares {
  const count = { light: 0, lightAsleep: 0, dark: 0, darkAsleep: 0, asleep: 0, rem: 0 };
  for (let e = 0; e < stages.length; e += 1) {
    const asleep = stages[e] === nrem || stages[e] === rem;
    if (light[e]) {
      count.light += 1;
      if (asleep) count.lightAsleep += 1;
    } else {
      count.dark += 1;
      if (asleep) count.darkAsleep += 1;
    }
    if (asleep) count.asleep += 1;
    if (stages[e] === rem) count.rem += 1;
  }
  const share = (part: number, whole: number): number => (whole > 0 ? part / whole : 0);
  return { light: share(count.lightAsleep, count.light), dark: share(count.darkAsleep, count.dark), rem: share(count.rem, count.asleep) };
}
