// Draws a page of traces on a canvas, the way a sleep laboratory's screen shows it: an opaque
// ground, a line each second, one row a channel with its label, a scale bar, and the time of the
// night along the bottom.

import { envelope, type Envelope } from './envelope.ts';
import { roundSize, type TraceLayout } from './layout.ts';

export interface TraceColours {
  ground: string;
  trace: string;
  /** A trace shown for comparison beside the device's own. */
  reference: string;
  /** A contact that is no longer good. */
  warn: string;
  /** The line at each second, and the stronger one every five. */
  grid: string;
  gridStrong: string;
  label: string;
}

export interface TracePage {
  /** Seconds of the night across the page. */
  seconds: number;
  /** The samples of each row's channel over the page, or null while they are on their way. */
  data: readonly (Float32Array | null)[];
  /** The second of the night at the left edge of the page, and how a second is written as a time of day. With both, the time runs along the bottom. */
  from?: number;
  clock?: (second: number) => string;
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const FONT = '500 12px "Inter Tight Variable", system-ui, sans-serif';
const SMALL_FONT = '500 11px "Inter Tight Variable", system-ui, sans-serif';
let scratch: Envelope | undefined;

/** Draws the page. The context is taken to be scaled so that one unit is one CSS pixel. */
export function drawTraces(ctx: Context, layout: TraceLayout, page: TracePage, colours: TraceColours, pixelRatio = 1): void {
  const fullWidth = layout.left + layout.width;
  ctx.fillStyle = colours.ground;
  ctx.fillRect(0, 0, fullWidth, layout.height);

  // A line each second, stronger every five. A page that holds minutes has a line for each epoch
  // of thirty seconds instead, and one that holds many minutes a line every five.
  const [finest, strong] = page.seconds <= 30 ? [1, 5] : page.seconds <= 120 ? [10, 30] : page.seconds <= 600 ? [30, 300] : [300, 1800];
  // On a narrow screen the finer lines would stand too close to count by: only the stronger ones are drawn.
  const every = finest * layout.perSecond < 12 ? strong : finest;
  ctx.lineWidth = 1;
  const rowsEnd = layout.height - layout.ruler;
  for (let second = 0; second <= page.seconds; second += every) {
    const x = Math.round(layout.left + second * layout.perSecond) + 0.5;
    ctx.strokeStyle = second % strong === 0 ? colours.gridStrong : colours.grid;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    // A stronger line runs on into the ruler, where its time is written.
    ctx.lineTo(x, second % strong === 0 ? layout.height : rowsEnd);
    ctx.stroke();
  }

  // The time of the night at each stronger line, as a laboratory's screen gives it along the
  // bottom: to the second on a page of seconds, to the minute on a page of minutes. Where the
  // lines stand too close for that, at every second or third of them.
  if (page.clock && page.from !== undefined && layout.ruler > 0) {
    ctx.font = SMALL_FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = colours.label;
    const text = (second: number): string => (page.seconds <= 120 ? page.clock!(second) : page.clock!(second).slice(0, 5));
    const wide = ctx.measureText(text(page.from)).width + 14;
    const skip = Math.max(1, Math.ceil(wide / (strong * layout.perSecond)));
    for (let second = 0, n = 0; second < page.seconds; second += strong, n += 1) {
      const x = layout.left + second * layout.perSecond;
      if (n % skip !== 0 || x + wide > layout.left + layout.width) continue;
      ctx.fillText(text(page.from + second), x + 5, rowsEnd + layout.ruler / 2 + 0.5);
    }
  }

  // The traces, kept inside the plot. A large wave may reach into the rows beside its own.
  ctx.save();
  ctx.beginPath();
  ctx.rect(layout.left, 0, layout.width, rowsEnd);
  ctx.clip();
  ctx.strokeStyle = colours.trace;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  const columns = Math.max(1, Math.round(layout.width * pixelRatio));
  layout.rows.forEach((row, index) => {
    const samples = page.data[index];
    if (!samples || samples.length === 0) return;
    scratch = envelope(samples, 0, samples.length, columns, scratch);
    const { low, high } = scratch;
    ctx.strokeStyle = row.channel.reference ? colours.reference : colours.trace;
    ctx.beginPath();
    for (let column = 0; column < columns; column += 1) {
      const x = layout.left + (column + 0.5) / pixelRatio;
      const a = row.centre + row.scale * (high[column]! - row.middle);
      const b = row.centre + row.scale * (low[column]! - row.middle);
      if (column === 0) ctx.moveTo(x, a);
      else ctx.lineTo(x, a);
      if (b !== a) ctx.lineTo(x, b);
    }
    ctx.stroke();
  });
  ctx.restore();

  // The labels, on the ground to the left of the plot.
  ctx.fillStyle = colours.ground;
  ctx.fillRect(0, 0, layout.left, layout.height);
  ctx.font = FONT;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colours.label;
  // Beside each label, how well the channel's electrodes touch the head: told by shape, and by
  // colour as well. A full dot is good, a half one fair, a ring poor, a cross off.
  const marked = layout.rows.some((row) => row.channel.contact !== undefined);
  for (const row of layout.rows) {
    ctx.fillStyle = colours.label;
    ctx.fillText(row.channel.label, marked ? 24 : 12, row.centre);
    const contact = row.channel.contact;
    if (contact === undefined) continue;
    const [x, y, r] = [13, row.centre, 3.5];
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = ctx.fillStyle = contact === 'good' ? colours.label : contact === 'off' ? colours.trace : colours.warn;
    ctx.beginPath();
    if (contact === 'off') {
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r);
      ctx.lineTo(x - r, y + r);
      ctx.stroke();
    } else if (contact === 'poor') {
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.stroke();
    } else if (contact === 'fair') {
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, r, 0.5 * Math.PI, 1.5 * Math.PI);
      ctx.fill();
    } else {
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  ctx.fillStyle = colours.label;
  ctx.lineWidth = 1;

  // Which way is up for the channels on the head, in the corner under the labels: a sleep record
  // draws negative up, and a reader used to the other way has to be told.
  const head = layout.rows.find((row) => row.channel.kind === 'head');
  if (head && layout.ruler > 0) {
    ctx.font = SMALL_FONT;
    ctx.fillText(head.scale > 0 ? 'negative up' : 'positive up', 12, layout.height - layout.ruler / 2 + 0.5);
    ctx.font = FONT;
  }

  // The scale, in the corner of the label column: how tall the first row's unit is.
  const first = layout.rows[0];
  if (first) {
    const size = roundSize(first.halfRange);
    const tall = Math.abs(first.scale) * size;
    const x = layout.left - 9.5;
    const y = Math.round(first.centre + tall / 2) + 0.5;
    ctx.strokeStyle = colours.label;
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y - tall);
    ctx.lineTo(x - 3, y - tall);
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.font = SMALL_FONT;
    ctx.fillText(`${size} ${first.channel.unit === 'uV' ? 'µV' : first.channel.unit}`, x - 6, first.centre + first.height * 0.42);
    ctx.textAlign = 'left';
  }
}
