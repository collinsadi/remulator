import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, over, parseColour, stack, type Paint, type Rgb } from '../src/lib/contrast.ts';
import { ACCENT, CUE, GLASS_TINT, SET_FILL } from '../src/lib/surfaces.ts';

// The colours as the stylesheet declares them.
const css = readFileSync(new URL('../src/styles/app.css', import.meta.url), 'utf8');
const tokens = new Map<string, string>();
for (const [, name, value] of css.matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)) tokens.set(name!, value!.trim());
const paint = (name: string): Paint => {
  const value = tokens.get(name);
  if (value === undefined) throw new Error(`There is no colour called ${name}.`);
  return parseColour(value);
};
const solid = (name: string): Rgb => {
  const { rgb, alpha } = paint(name);
  if (alpha !== 1) throw new Error(`${name} is not a solid colour.`);
  return rgb;
};

// The brightest thing a panel can lie over is as good as white: a lit lampshade in the evening and
// the sky in the bedroom's window by day were each measured at 0.98 of white, through a whole night
// from each of the camera's places.
const BRIGHTEST: Rgb = [255, 255, 255];
const BLACK: Paint['rgb'] = [0, 0, 0];
/** Clear glass over the brightest scene: its tint is black, and covers this share of what is behind. */
const glass = (tint: number): Rgb => over({ rgb: BLACK, alpha: tint }, BRIGHTEST);

const TEXT = ['fg', 'fg-soft', 'fg-2', 'fg-3', 'amber-text'] as const;
const ratio = (text: string, ground: Rgb): number => contrast(over(paint(text), ground), ground);

describe('the contrast maths', () => {
  it('reads the forms the tokens are written in', () => {
    expect(parseColour('#fff')).toEqual({ rgb: [255, 255, 255], alpha: 1 });
    expect(parseColour('#0c0c0d')).toEqual({ rgb: [12, 12, 13], alpha: 1 });
    expect(parseColour('rgb(255 255 255 / 0.5)')).toEqual({ rgb: [255, 255, 255], alpha: 0.5 });
    expect(parseColour('rgb(18 18 20)')).toEqual({ rgb: [18, 18, 20], alpha: 1 });
    expect(() => parseColour('tomato')).toThrow(/not a colour/);
  });

  it('gives the ratios the guidelines give', () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    expect(contrast([255, 255, 255], [255, 255, 255])).toBe(1);
    // A mid grey the guidelines quote: #767676 on white is the last grey that holds 4.5 to 1.
    expect(contrast([118, 118, 118], [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    expect(contrast([119, 119, 119], [255, 255, 255])).toBeLessThan(4.5);
    expect(over({ rgb: [0, 0, 0], alpha: 0.5 }, [255, 255, 255])).toEqual([127.5, 127.5, 127.5]);
  });
});

describe('a colour handed to the glass kit as a value', () => {
  it('is the token of the same name', () => {
    expect(parseColour(ACCENT)).toEqual(paint('accent'));
    expect(parseColour(SET_FILL)).toEqual(paint('set-fill'));
  });
});

describe('the cue colour in the scene', () => {
  it('is the token of the same name: a band’s light is of the colour every mark of a cue is', () => {
    expect(parseColour(CUE)).toEqual(paint('cue'));
  });
});

describe('text holds 4.5 to 1 wherever it may stand', () => {
  it('on every opaque ground', () => {
    // The lightest ground, a chosen tab, carries only the two strongest text colours.
    const quiet = new Set(['fg-2', 'fg-3']);
    for (const ground of ['screen', 'night', 'sheet', 'tile', 'tile-raised', 'pill', 'tab', 'tab-active']) {
      for (const text of TEXT) {
        if (ground === 'tab-active' && quiet.has(text)) continue;
        expect(ratio(text, solid(ground)), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('on a track laid over a sheet, where a choice not taken stands, in the whole steps a browser uses', () => {
    const [red, green, blue] = stack(solid('sheet'), paint('track'));
    const ground: Rgb = [Math.round(red), Math.round(green), Math.round(blue)];
    for (const text of ['fg', 'fg-soft', 'fg-2'] as const)
      expect(ratio(text, ground), `${text} on track on sheet`).toBeGreaterThanOrEqual(4.5);
  });

  it('on frost over the brightest scene', () => {
    const frost = over(paint('frost'), BRIGHTEST);
    for (const text of TEXT) expect(ratio(text, frost), `${text} on frost`).toBeGreaterThanOrEqual(4.5);
  });

  it('on the flat fills of glass that carries words', () => {
    const body = glass(GLASS_TINT.words);
    for (const fill of ['track', 'track-raised']) {
      expect(ratio('fg', stack(body, paint(fill))), `fg on ${fill} on glass`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('as dark text on the accent, and never as white', () => {
    expect(contrast(solid('on-accent'), solid('accent'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(solid('on-accent'), solid('accent-hover'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(solid('fg'), solid('accent'))).toBeLessThan(4.5);
  });
});

describe('the first page’s colours', () => {
  it('are the Studio’s, under the same names', () => {
    const landing = readFileSync(new URL('../src/landing/landing.css', import.meta.url), 'utf8');
    const declared = [...landing.matchAll(/--color-([a-z0-9-]+):\s*([^;]+);/g)];
    expect(declared.length).toBeGreaterThan(0);
    for (const [, name, value] of declared) expect(value!.trim(), name).toBe(tokens.get(name!));
  });
});

describe('symbols and marks hold 3 to 1', () => {
  it('a symbol on glass, and on its flat fills', () => {
    const body = glass(GLASS_TINT.symbols);
    expect(ratio('fg', body)).toBeGreaterThanOrEqual(3);
    for (const fill of ['track', 'track-raised']) {
      expect(ratio('fg', stack(body, paint(fill))), `fg on ${fill} on glass`).toBeGreaterThanOrEqual(3);
    }
  });

  it('every stage, the cue and a trace on the ground of a plot', () => {
    const ground = solid('night');
    for (const mark of ['stage-wake', 'stage-rem', 'stage-n1', 'stage-n2', 'stage-n3', 'cue', 'trace', 'accent']) {
      expect(ratio(mark, ground), mark).toBeGreaterThanOrEqual(3);
    }
  });

  it('neighbouring depths of sleep can be told apart without their rows', () => {
    // Position carries the stage; the steps of grey are an aid, and still differ by a clear margin.
    expect(contrast(solid('stage-n1'), solid('stage-n2'))).toBeGreaterThanOrEqual(1.5);
    expect(contrast(solid('stage-n2'), solid('stage-n3'))).toBeGreaterThanOrEqual(1.5);
  });
});
