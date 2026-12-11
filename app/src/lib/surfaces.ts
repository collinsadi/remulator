// The grounds that things stand on over the scene, as numbers the components and the contrast
// test share. The scene can be bright (dawn), so each ground is dark enough by itself to carry
// what is put on it. Until the brightest frame of the scene has been measured, it is taken to be
// white.

/**
 * How much of a body of clear glass is its dark tint, from 0 (clear) to 1 (solid).
 * Glass that carries only symbols needs them to hold 3 to 1. Glass that also carries a figure or
 * a word, on one of its flat fills, is darker, so that the text holds 4.5 to 1.
 */
export const GLASS_TINT = { symbols: 0.55, words: 0.72 } as const;

/**
 * The accent, for the parts of the glass kit that take a colour as a value and cannot read a
 * token. A test keeps it the same as the stylesheet's.
 */
export const ACCENT = '#db8058';

/**
 * The fill of a setting that is on or part of the way along: a switch that is on, a slider up to
 * its thumb. It is a grey, not the accent, which a view spends once, on its primary action. A
 * white knob stands clear of it. A test keeps it the same as the stylesheet's.
 */
export const SET_FILL = '#8e8e93';

/**
 * The cue colour, for the scene, which cannot read a token: a band's own light on the closed eyes
 * is of it, as every mark of a cue is. A test keeps it the same as the stylesheet's.
 */
export const CUE = '#ff5a45';
