// The whole night as a ribbon: one mark for each 30 seconds, placed by its stage, wake at the top
// and deep sleep at the bottom, as a hypnogram is drawn. The stage is carried by where a mark sits
// as well as by its colour.

export type StageName = 'W' | 'N1' | 'N2' | 'N3' | 'R';

/** The rows of the ribbon, from the top. */
export const RIBBON_ROWS: readonly StageName[] = ['W', 'R', 'N1', 'N2', 'N3'];

export interface RibbonColours {
  ground: string;
  stage: Readonly<Record<StageName, string>>;
  /** The faint lines between the rows. */
  rule: string;
  /** Something the visitor did to the night. */
  cue: string;
}

/** The ribbon's colours as the page has them: its tokens, read where an element stands. */
export function ribbonColours(element: Element): RibbonColours {
  const style = getComputedStyle(element);
  const token = (name: string): string => style.getPropertyValue(name).trim();
  return {
    ground: token('--color-night'),
    rule: token('--color-line-subtle'),
    cue: token('--color-cue'),
    stage: {
      W: token('--color-stage-wake'),
      R: token('--color-stage-rem'),
      N1: token('--color-stage-n1'),
      N2: token('--color-stage-n2'),
      N3: token('--color-stage-n3')
    }
  };
}

/** A moment to mark on the ribbon: something the visitor did to the night, such as a sound. */
export interface RibbonTick {
  time: number;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Draws the ribbon. The context is taken to be scaled so that one unit is one CSS pixel. Each tick
 * is a line down the whole ribbon with a notch at its top: a shape no stage has, so it is not told
 * from the stages by its colour alone. `hours` are the seconds of the night at which a clock hour
 * falls.
 */
export function drawRibbon(
  ctx: Context,
  stages: readonly string[],
  width: number,
  height: number,
  colours: RibbonColours,
  ticks: readonly RibbonTick[] = [],
  duration = stages.length * 30,
  hours: readonly number[] = []
): void {
  ctx.fillStyle = colours.ground;
  ctx.fillRect(0, 0, width, height);
  const rowHeight = height / RIBBON_ROWS.length;
  ctx.fillStyle = colours.rule;
  for (let row = 1; row < RIBBON_ROWS.length; row += 1) ctx.fillRect(0, Math.round(row * rowHeight), width, 1);
  // A faint line at each hour of the clock, under the stages, to tell how far into the night a place is.
  if (duration > 0) for (const hour of hours) ctx.fillRect(Math.round((hour / duration) * width), 0, 1, height);
  if (stages.length === 0) return;
  drawStages(ctx, stages, width, rowHeight, colours);
  if (duration <= 0) return;
  ctx.fillStyle = colours.cue;
  for (const tick of ticks) {
    const x = Math.round(Math.min(width - 1, Math.max(1, (tick.time / duration) * width)));
    ctx.fillRect(x - 1, 0, 2, height);
    ctx.beginPath();
    ctx.moveTo(x - 5, 0);
    ctx.lineTo(x + 5, 0);
    ctx.lineTo(x, 7);
    ctx.closePath();
    ctx.fill();
  }
}

function drawStages(ctx: Context, stages: readonly string[], width: number, rowHeight: number, colours: RibbonColours): void {
  const cell = width / stages.length;
  // Runs of one stage are drawn as one mark, so a long night costs a few hundred rectangles.
  let from = 0;
  for (let epoch = 1; epoch <= stages.length; epoch += 1) {
    if (epoch < stages.length && stages[epoch] === stages[from]) continue;
    const stage = stages[from] as StageName;
    const row = RIBBON_ROWS.indexOf(stage);
    if (row >= 0) {
      ctx.fillStyle = colours.stage[stage];
      const x = from * cell;
      ctx.fillRect(x, row * rowHeight + 1, Math.max(1, (epoch - from) * cell), rowHeight - 1);
    }
    from = epoch;
  }
}

/** The moment of the night under a point of the ribbon. */
export function timeAt(x: number, width: number, duration: number): number {
  return Math.min(duration, Math.max(0, (x / width) * duration));
}

/** The start of the next stretch of a stage after a moment, or null if there is none. */
export function nextStart(stages: readonly string[], stage: string, after: number, epochSeconds = 30): number | null {
  let epoch = Math.floor(after / epochSeconds) + 1;
  // Out of the stretch the moment is in, if it is in one.
  while (epoch < stages.length && stages[epoch] === stage && stages[epoch - 1] === stage) epoch += 1;
  for (; epoch < stages.length; epoch += 1) if (stages[epoch] === stage && stages[epoch - 1] !== stage) return epoch * epochSeconds;
  return null;
}
