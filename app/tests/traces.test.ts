import { describe, expect, it } from 'vitest';
import { envelope } from '../src/traces/envelope.ts';
import { clockSeconds, clockText, LABEL_WIDTH, layoutTraces, pageStart, roundSize, RULER_HEIGHT } from '../src/traces/layout.ts';

describe('a trace reduced to what the screen can show', () => {
  it('keeps the lowest and the highest sample of every column', () => {
    const samples = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 7) * 50 + (i === 503 ? 400 : 0));
    const { low, high } = envelope(samples, 0, 1000, 100);
    for (let column = 0; column < 100; column += 1) {
      const part = Array.from(samples.subarray(column * 10, column * 10 + 10));
      expect(high[column]).toBeGreaterThanOrEqual(Math.max(...part) - 1e-6);
      expect(low[column]).toBeLessThanOrEqual(Math.min(...part) + 1e-6);
    }
    // A single sharp sample is not lost.
    expect(high[50]).toBeCloseTo(samples[503]!, 3);
  });

  it('stays joined from one column to the next', () => {
    const samples = Float32Array.from({ length: 640 }, (_, i) => i);
    const { low, high } = envelope(samples, 0, 640, 64);
    for (let column = 1; column < 64; column += 1) expect(low[column]).toBeLessThanOrEqual(high[column - 1]! + 1e-6);
  });

  it('holds its value where there are fewer samples than columns', () => {
    const samples = Float32Array.from([1, 5, 2]);
    const { low, high } = envelope(samples, 0, 3, 9);
    // Each sample falls in one column; that column runs from the value before it to its own, and
    // the columns after it hold its value.
    expect(Array.from(high)).toEqual([1, 1, 1, 1, 1, 5, 5, 5, 5]);
    expect(Array.from(low)).toEqual([1, 1, 1, 1, 1, 1, 5, 5, 2]);
  });

  it('shows a part of the samples, and nothing of none', () => {
    const samples = Float32Array.from({ length: 100 }, (_, i) => i);
    const part = envelope(samples, 40, 20, 4);
    expect(Array.from(part.high)).toEqual([44, 49, 54, 59]);
    expect(Array.from(envelope(samples, 0, 0, 4).high)).toEqual([0, 0, 0, 0]);
    // The arrays it is handed are filled and handed back.
    expect(envelope(samples, 0, 100, 4, part)).toBe(part);
  });
});

describe('a page of traces', () => {
  const channels = [
    { label: 'F4-M1', kind: 'head', unit: 'uV', rate: 256 },
    { label: 'Chin', kind: 'muscle', unit: 'uV', rate: 256 },
    { label: 'SpO2', kind: 'oximetry', unit: '%', rate: 16 }
  ];

  it('gives every channel a row, in order, and 30 seconds the width of the plot', () => {
    // The rows share the height that the ruler along the bottom leaves them.
    const layout = layoutTraces(channels, 1000 + LABEL_WIDTH, 300 + RULER_HEIGHT, 30);
    expect(layout.rows.map((row) => row.channel.label)).toEqual(['F4-M1', 'Chin', 'SpO2']);
    expect(layout.rows.map((row) => row.centre)).toEqual([50, 150, 250]);
    expect(layout.ruler).toBe(RULER_HEIGHT);
    expect(layout.left).toBe(LABEL_WIDTH);
    expect(layout.perSecond).toBeCloseTo(1000 / 30, 9);
  });

  it('draws negative up for the channels on the head, and more up for the rest', () => {
    const layout = layoutTraces(channels, 1000, 300, 30);
    expect(layout.rows[0]!.scale).toBeGreaterThan(0);
    expect(layout.rows[1]!.scale).toBeLessThan(0);
    // A gain of two doubles a channel's height on the page.
    const louder = layoutTraces(channels, 1000, 300, 30, { 'F4-M1': 2 });
    expect(louder.rows[0]!.scale).toBeCloseTo(2 * layout.rows[0]!.scale, 9);
    expect(louder.rows[1]!.scale).toBe(layout.rows[1]!.scale);
    // A voltage swings about zero; oxygen is read against its usual level.
    expect(layout.rows.map((row) => row.middle)).toEqual([0, 0, 94]);
    // Asked for positive up, the head's channels turn over and the rest stay.
    const turned = layoutTraces(channels, 1000, 300, 30, {}, true);
    expect(turned.rows[0]!.scale).toBe(-layout.rows[0]!.scale);
    expect(turned.rows[1]!.scale).toBe(layout.rows[1]!.scale);
  });

  it('picks round sizes for a scale bar', () => {
    expect([roundSize(75), roundSize(120), roundSize(30), roundSize(1.4), roundSize(0.06)]).toEqual([50, 100, 20, 1, 0.05]);
  });

  it('counts pages from lights-out and tells the time of day', () => {
    expect(pageStart(95, 30)).toBe(90);
    expect(pageStart(95, 10)).toBe(90);
    expect(pageStart(-3, 30)).toBe(0);
    expect(clockText('23:00', 0)).toBe('23:00:00');
    expect(clockText('23:00', 3725.9)).toBe('00:02:05');
    expect(clockText('22:30', 8 * 3600)).toBe('06:30:00');
    // The seconds of the day keep their fraction, and stay within one day either way.
    expect(clockSeconds('23:00', 0)).toBe(23 * 3600);
    expect(clockSeconds('23:00', 3725.5)).toBe(125.5);
    expect(clockSeconds('00:10', -900)).toBe(86400 - 300);
  });
});

describe('the ribbon of the night', () => {
  it('finds where the next stretch of a stage begins', async () => {
    const { nextStart, timeAt } = await import('../src/transport/ribbon.ts');
    const stages = ['W', 'N1', 'N2', 'N2', 'R', 'R', 'N2', 'R', 'W'];
    expect(nextStart(stages, 'R', 0)).toBe(120);
    // From inside a stretch of REM, it is the one after.
    expect(nextStart(stages, 'R', 130)).toBe(210);
    expect(nextStart(stages, 'R', 215)).toBeNull();
    expect(nextStart(stages, 'N3', 0)).toBeNull();
    expect(timeAt(50, 200, 28800)).toBe(7200);
    expect(timeAt(-5, 200, 28800)).toBe(0);
    expect(timeAt(900, 200, 28800)).toBe(28800);
  });

  it('draws each stage in its own row, and a tick where the visitor did something', async () => {
    const { drawRibbon } = await import('../src/transport/ribbon.ts');
    const filled: { colour: string; x: number; y: number; width: number; height: number }[] = [];
    const notches: number[] = [];
    const context = {
      fillStyle: '',
      fillRect(x: number, y: number, width: number, height: number) {
        filled.push({ colour: this.fillStyle, x, y, width, height });
      },
      beginPath() {},
      moveTo() {},
      lineTo(x: number, y: number) {
        if (y > 0) notches.push(x);
      },
      closePath() {},
      fill() {}
    };
    const colours = { ground: 'ground', rule: 'rule', cue: 'cue', stage: { W: 'w', N1: 'n1', N2: 'n2', N3: 'n3', R: 'r' } };
    const stages = ['W', 'W', 'N2', 'N2', 'N2', 'R', 'N3', 'N3'];
    drawRibbon(context as unknown as CanvasRenderingContext2D, stages, 400, 50, colours, [{ time: 60 }], 240, [180]);

    // Wake is the top row and deep sleep the bottom one; a run of one stage is one mark.
    const marks = filled.filter((mark) => ['w', 'n2', 'r', 'n3'].includes(mark.colour));
    expect(marks.map((mark) => mark.colour)).toEqual(['w', 'n2', 'r', 'n3']);
    expect(marks.map((mark) => Math.floor(mark.y / 10))).toEqual([0, 3, 1, 4]);
    expect(marks[1]).toMatchObject({ x: 100, width: 150 });
    // The tick stands a quarter of the way along, runs the whole height, and has its notch.
    const tick = filled.find((mark) => mark.colour === 'cue')!;
    expect(tick).toMatchObject({ x: 99, y: 0, width: 2, height: 50 });
    expect(notches).toEqual([100]);
    // An hour of the clock is a faint line down the whole ribbon, three quarters of the way along here.
    expect(filled).toContainEqual({ colour: 'rule', x: 300, y: 0, width: 1, height: 50 });
  });

  it('draws a rat’s day in its own rows, with the hours of light on a lighter ground', async () => {
    const { drawRibbon } = await import('../src/transport/ribbon.ts');
    const filled: { colour: string; x: number; y: number; width: number; height: number }[] = [];
    const context = {
      fillStyle: '',
      fillRect(x: number, y: number, width: number, height: number) {
        filled.push({ colour: this.fillStyle, x, y, width, height });
      }
    };
    const colours = { ground: 'ground', rule: 'rule', cue: 'cue', lit: 'lit', stage: { W: 'w', NREM: 'nrem', REM: 'rem' } };
    const stages = ['W', 'NREM', 'NREM', 'REM', 'W', 'NREM', 'REM', 'W'];
    drawRibbon(
      context as unknown as CanvasRenderingContext2D,
      stages,
      400,
      60,
      colours,
      [],
      32,
      [],
      ['W', 'REM', 'NREM'],
      [1, 1, 1, 1, 0, 0, 0, 0]
    );

    // The lights are on for the first half: one stretch of lit ground, under everything else.
    expect(filled.filter((mark) => mark.colour === 'lit')).toEqual([{ colour: 'lit', x: 0, y: 0, width: 200, height: 60 }]);
    expect(filled.findIndex((mark) => mark.colour === 'lit')).toBe(1);
    // Wake at the top, then REM, then NREM at the bottom; a run of one stage is one mark.
    const marks = filled.filter((mark) => ['w', 'nrem', 'rem'].includes(mark.colour));
    expect(marks.map((mark) => [mark.colour, Math.floor(mark.y / 20)])).toEqual([
      ['w', 0],
      ['nrem', 2],
      ['rem', 1],
      ['w', 0],
      ['nrem', 2],
      ['rem', 1],
      ['w', 0]
    ]);
    expect(marks[1]).toMatchObject({ x: 50, width: 100 });
  });
});
