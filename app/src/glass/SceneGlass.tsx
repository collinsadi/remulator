// Glass that floats over the scene.
//
// The kit's own button and group take their picture of what is behind them when something about
// them changes. Over a scene that moves, the glass has to look again, and these thin hosts around
// the kit's layer are asked to: clear glass, told each time the scene is to be looked at, and
// left alone while it rests.
//
// The kit's layer can also look on every frame by itself (`live`). That setting is left as it
// is for as long as a piece of glass is there: to change it is to take the layer down and put it
// up again, and for a frame or two the glass is its plain stand-in. Glass asked to look keeps
// its place.
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { GlassLayer } from '@/components/liquid-glass';
import { GLASS_TINT } from '@/lib/surfaces';
import { useTintedGlass } from '@/lib/tier';

// What a host looks like before the glass draws, and for good when the plain look is on.
const PLAIN = 'bg-glass shadow-glass backdrop-blur-[24px] backdrop-saturate-[1.6]';

interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
  /** How much tint covers the scene, 0 to 1. More tint, steadier contrast for words. */
  tint?: number;
  /** How much the scene is frosted, in px. */
  blur?: number;
  /** Repaint on every frame, for as long as the glass is there. Left out, it looks when it is asked to (`lookAgain`). */
  live?: boolean;
}

/**
 * Asks every piece of glass over the scene to look at it again: each takes one new picture of
 * what is behind it on its next frame, if the one it has is old enough, and draws once.
 *
 * The kit reads what is behind still glass again when something under the glass has scrolled:
 * that is how it is told that what it bends has changed and the glass itself has not. The scene
 * is such a thing, so the scene's copy says it has scrolled. (Telling each piece of glass to
 * measure itself again does more than is wanted: the glass then goes on drawing, and takes a
 * new picture eight times a second for as long as it does.)
 */
export function lookAgain(): void {
  document.querySelector('[data-scene-copy]')?.dispatchEvent(new Event('scroll'));
}

/** One body of glass that holds a cluster of controls. It stays still under the pointer. */
export function SceneGlass({ children, tint = GLASS_TINT.symbols, blur = 4, live = false, className = '', ...rest }: SurfaceProps) {
  // A tier that cannot afford the scene behind its glass has tinted glass, which looks at nothing.
  const tinted = useTintedGlass();
  return (
    <div data-glass-host="" data-scene-glass="" className={`relative isolate ${PLAIN} ${className}`} {...rest}>
      <GlassLayer material={tinted ? 'tinted' : 'clear'} tint={tint} blur={blur} live={!tinted && live} swell={false} />
      {children}
    </div>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children?: ReactNode;
  tint?: number;
  /** Repaint on every frame, for as long as the glass is there. Left out, it looks when it is asked to. */
  live?: boolean;
}

/**
 * A single glass button over the scene. It swells under the pointer, as the kit's buttons do. One
 * that stays pressed (`aria-pressed`) shows it in the colour of its symbol.
 */
export function SceneGlassButton({
  children,
  tint = GLASS_TINT.symbols,
  live = false,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  const tinted = useTintedGlass();
  return (
    <button
      type={type}
      data-glass-host=""
      data-scene-glass=""
      className={`relative isolate inline-grid size-12 shrink-0 place-items-center rounded-full text-fg aria-pressed:text-accent ${PLAIN} ${className}`}
      {...rest}
    >
      <GlassLayer material={tinted ? 'tinted' : 'clear'} tint={tint} live={!tinted && live} pull={false} />
      {children}
    </button>
  );
}
