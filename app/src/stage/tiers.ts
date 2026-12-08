// How finely the stage draws. Four tiers, from all that this project draws down to the least
// that is still the scene: each leaves out what the one above it has, and none changes what is
// shown, only how finely. One is chosen for a machine by a short measurement when the page first
// opens there, and a visitor can choose another in Settings. Within a tier the stage still draws
// fewer pixels when its frames come late, down to the tier's floor and no further.

export type TierName = 'finest' | 'fine' | 'light' | 'lightest';

export interface Tier {
  /** The most device pixels for one CSS pixel in each room. */
  pixels: { studio: number; bedroom: number };
  /** The fewest the picture is ever drawn with: a picture that is in time and blurred does not count. */
  fewest: { studio: number; bedroom: number };
  /** How fine the pictures of the lamps' shadows are, each way, against the finest. */
  shadows: number;
  /** The most layers a crop of hair is drawn in. */
  hair: number;
  /** Whether a lamp behind thin flesh shows through it: an ear, the wing of a nostril. */
  through: boolean;
  /** Whether the fine relief of skin and cloth is worked out: pores, grain, creases. */
  relief: boolean;
  /** Whether the glass over the scene bends the scene itself, or lies over it as a tint. */
  glass: 'clear' | 'tinted';
}

/**
 * The tiers, finest first. `fine` is what an Apple Silicon laptop with no fan draws at 60 frames
 * a second. A whole room fills the window and every pixel of it is lit by several lights: on such
 * a laptop the bedroom at two device pixels took 15 ms of the GPU a frame, and at one and a half,
 * 10. Below a tier's fewest pixels the picture is plainly soft.
 */
export const TIERS: Readonly<Record<TierName, Tier>> = {
  finest: {
    pixels: { studio: 2, bedroom: 2 },
    fewest: { studio: 1.5, bedroom: 1.25 },
    shadows: 1,
    hair: 28,
    through: true,
    relief: true,
    glass: 'clear'
  },
  fine: {
    pixels: { studio: 2, bedroom: 1.5 },
    fewest: { studio: 1.25, bedroom: 1 },
    shadows: 1,
    hair: 28,
    through: true,
    relief: true,
    glass: 'clear'
  },
  light: {
    pixels: { studio: 1.5, bedroom: 1.25 },
    fewest: { studio: 1, bedroom: 1 },
    shadows: 0.5,
    hair: 16,
    through: true,
    relief: false,
    glass: 'clear'
  },
  lightest: {
    pixels: { studio: 1, bedroom: 1 },
    fewest: { studio: 0.75, bedroom: 0.75 },
    shadows: 0.5,
    hair: 10,
    through: false,
    relief: false,
    glass: 'tinted'
  }
};

export const TIER_NAMES: readonly TierName[] = ['finest', 'fine', 'light', 'lightest'];

/** What a visitor reads for each tier. */
export const TIER_WORDS: Readonly<Record<TierName, string>> = { finest: 'Finest', fine: 'Fine', light: 'Light', lightest: 'Lightest' };

/**
 * How long the measurement's fixed piece of drawing takes, drawn once, on the machine `fine` is
 * named for: milliseconds. Measured on 8 December 2026 at 4.6 to 5.3 in five goes of six, and 7.0
 * in the sixth. A machine is given a tier by how long it takes against this.
 */
export const REFERENCE_MS = 5;

/**
 * Up to how many times the reference each tier is given at. The steps are wide: a laptop with no
 * fan takes more than half as long again over the same drawing once it is warm, and is to be
 * given the same tier warm as cold.
 */
const UP_TO: readonly [TierName, number][] = [
  ['finest', 0.4],
  ['fine', 2.4],
  ['light', 6]
];

/** The tier for a machine that took `ms` over the measurement's piece of drawing. */
export function tierFor(ms: number, reference = REFERENCE_MS): TierName {
  // A measurement that says nothing is taken for the middle of the road.
  if (!Number.isFinite(ms) || ms <= 0) return 'fine';
  for (const [name, most] of UP_TO) if (ms <= most * reference) return name;
  return 'lightest';
}

/** The middle of some measurements: what one of them that was disturbed does not move. */
export function middle(times: readonly number[]): number {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)]! : NaN;
}

export const isTierName = (value: unknown): value is TierName =>
  typeof value === 'string' && (TIER_NAMES as readonly string[]).includes(value);
