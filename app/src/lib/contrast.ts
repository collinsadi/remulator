// Contrast between a colour and what it stands on, as the Web Content Accessibility Guidelines
// (version 2) work it out: the relative luminance of each, and the ratio of the lighter to the
// darker with a small allowance for glare.

export type Rgb = readonly [red: number, green: number, blue: number];

/** A colour that may let what is under it show through. `alpha` runs from 0 (clear) to 1 (solid). */
export interface Paint {
  rgb: Rgb;
  alpha: number;
}

/** Reads `#rgb`, `#rrggbb`, `rgb(r g b)` and `rgb(r g b / a)`, the forms the tokens are written in. */
export function parseColour(text: string): Paint {
  const value = text.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1]!.length === 3 ? [...hex[1]!].map((digit) => digit + digit).join('') : hex[1]!;
    return {
      rgb: [parseInt(digits.slice(0, 2), 16), parseInt(digits.slice(2, 4), 16), parseInt(digits.slice(4, 6), 16)],
      alpha: 1
    };
  }
  const rgb = /^rgb\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+%?))?\s*\)$/i.exec(value);
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? Number(rgb[4].slice(0, -1)) / 100 : Number(rgb[4]);
    return { rgb: [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])], alpha };
  }
  throw new RangeError(`"${text}" is not a colour this reads.`);
}

/** What is seen where a paint lies over a solid colour. */
export function over(top: Paint, under: Rgb): Rgb {
  const mix = (above: number, below: number): number => above * top.alpha + below * (1 - top.alpha);
  return [mix(top.rgb[0], under[0]), mix(top.rgb[1], under[1]), mix(top.rgb[2], under[2])];
}

/** Several paints over a solid colour, the first one lowest. */
export function stack(under: Rgb, ...paints: readonly Paint[]): Rgb {
  return paints.reduce<Rgb>((seen, paint) => over(paint, seen), under);
}

/** Relative luminance, 0 for black to 1 for white. */
export function luminance(rgb: Rgb): number {
  const linear = (value: number): number => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
}

/** The contrast ratio of two solid colours, from 1 (the same) to 21 (black on white). */
export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
