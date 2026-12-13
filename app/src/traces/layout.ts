// Where each channel goes on a page of traces, and how tall a microvolt is. The conventions are a
// sleep laboratory's: one row a channel, in the order the device lists them, 30 seconds a page for
// staging and 10 for detail, EEG drawn with negative up.

export interface TraceChannel {
  label: string;
  /** What the channel measures: it decides the row's scale and which way is up. */
  kind: string;
  unit: string;
  /** Samples a second. */
  rate: number;
  /** True for a channel shown for comparison beside the device's own: it is drawn fainter. */
  reference?: boolean;
  /** How well the worse of the channel's two electrodes touches the head. Left out, no mark is drawn. */
  contact?: 'good' | 'fair' | 'poor' | 'off';
}

export interface TraceRow {
  channel: TraceChannel;
  /** The middle of the row, in pixels from the top of the plot. */
  centre: number;
  /** The height of the row, in pixels. */
  height: number;
  /** Pixels for each unit of the channel: negative where the convention draws negative up. */
  scale: number;
  /** The value, in the channel's unit, that half a row stands for. */
  halfRange: number;
  /** The value that sits on the middle of the row: zero for a voltage, the usual level for a reading such as oxygen. */
  middle: number;
}

export interface TraceLayout {
  rows: TraceRow[];
  /** The left edge of the plot, after the labels. */
  left: number;
  width: number;
  height: number;
  /** The height of the strip along the bottom that carries the time, in pixels. */
  ruler: number;
  /** Pixels for each second. */
  perSecond: number;
}

/** What half a row stands for on the head's channels, in microvolts, before the viewer's gain. */
export const HEAD_HALF_RANGE = 75;

/**
 * What half a row stands for on a rat's EEG, from screws in the skull, before the viewer's gain. A page's largest swing
 * is about 140 µV awake and in REM, and 260 µV in NREM sleep: its sleep fills its row, and its wake half of it. Not
 * 200, so that each of the four heights has a scale bar of its own: 500, 200, 100 and 50 µV.
 */
export const SKULL_HALF_RANGE = 250;

/**
 * What half a row stands for on a rat's neck, in microvolts. Its swings are dense: drawn as far as the next row, they
 * would cover it. A page's largest is about 75 µV in a long wake (140 µV on one page in ten), 35 µV in a brief one and
 * 10 µV asleep. At this scale a long wake keeps to its own row on three pages in four, and the largest twitches of REM,
 * about 30 µV, still stand out of a neck that is all but still.
 */
export const NECK_HALF_RANGE = 150;

/** What half a row stands for, by kind of channel, in the channel's own unit, before the viewer's gain. */
const HALF_RANGE: Readonly<Record<string, number>> = {
  head: HEAD_HALF_RANGE,
  muscle: 40,
  skull: SKULL_HALF_RANGE,
  neck: NECK_HALF_RANGE,
  heart: 1.2,
  airflow: 1.4,
  'nasal-pressure': 1.6,
  effort: 0.4,
  oximetry: 8,
  snore: 0.06,
  position: 3
};

/** The value at the middle of a row, for the kinds of channel that do not swing about zero. */
const MIDDLE: Readonly<Record<string, number>> = { oximetry: 94, position: 2, effort: 0.25 };

/** The width kept for channel labels, in pixels. */
export const LABEL_WIDTH = 108;

/** The height kept under the rows for the time of the night, in pixels. */
export const RULER_HEIGHT = 18;

export function layoutTraces(
  channels: readonly TraceChannel[],
  width: number,
  height: number,
  pageSeconds: number,
  gains: Readonly<Record<string, number>> = {},
  positiveUp = false
): TraceLayout {
  const plotWidth = Math.max(1, width - LABEL_WIDTH);
  const rowsHeight = Math.max(1, height - RULER_HEIGHT);
  const rowHeight = channels.length ? rowsHeight / channels.length : rowsHeight;
  const rows = channels.map((channel, index) => {
    const halfRange = (HALF_RANGE[channel.kind] ?? 1) / (gains[channel.label] ?? 1);
    // Rows may overlap by half: large waves reach into their neighbours, as on a paper record.
    const pixels = (rowHeight * 0.75) / halfRange;
    return {
      channel,
      centre: (index + 0.5) * rowHeight,
      height: rowHeight,
      // On a sleep record negative is up for the head's channels, unless the viewer asks for the
      // other way; for the rest, up is more.
      scale: channel.kind === 'head' && !positiveUp ? pixels : -pixels,
      halfRange,
      middle: MIDDLE[channel.kind] ?? 0
    };
  });
  return { rows, left: LABEL_WIDTH, width: plotWidth, height, ruler: RULER_HEIGHT, perSecond: plotWidth / pageSeconds };
}

/** A round size for the scale bar: the largest of 1, 2 or 5 times a power of ten that is no more than `most`. */
export function roundSize(most: number): number {
  if (!(most > 0)) return 0;
  const power = Math.pow(10, Math.floor(Math.log10(most)));
  for (const step of [5, 2, 1]) if (step * power <= most) return step * power;
  return power;
}

/** The start of the page that holds a moment of the night: pages are counted from lights-out. */
export function pageStart(time: number, pageSeconds: number): number {
  return Math.floor(Math.max(0, time) / pageSeconds) * pageSeconds;
}

/** The seconds since midnight, a number of seconds after a bedtime written as "23:00": always a moment of one day. */
export function clockSeconds(bedtime: string, seconds: number): number {
  const [hours, minutes] = bedtime.split(':').map(Number) as [number, number];
  return (((hours * 3600 + minutes * 60 + seconds) % 86400) + 86400) % 86400;
}

/** A clock time as "03:10:25", for a number of seconds after a bedtime written as "23:00". */
export function clockText(bedtime: string, seconds: number): string {
  const total = clockSeconds(bedtime, Math.floor(seconds));
  const two = (value: number): string => (value < 10 ? `0${value}` : `${value}`);
  return `${two(Math.floor(total / 3600))}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}
