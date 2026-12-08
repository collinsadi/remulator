// Glass that floats over the scene.
//
// The kit's own button and group take their picture of what is behind them when something about
// them changes. Over a scene that moves, the glass has to look again on every frame, which the
// kit's layer can do. These are thin hosts around that layer: clear glass, repainted while the
// scene moves and left alone while it rests.
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { GlassLayer } from '@/components/liquid-glass';
import { GLASS_TINT } from '@/lib/surfaces';
import { useTintedGlass } from '@/lib/tier';
import { useSceneMoving } from '@/stage/activity';

// What a host looks like before the glass draws, and for good when the plain look is on.
const PLAIN = 'bg-glass shadow-glass backdrop-blur-[24px] backdrop-saturate-[1.6]';

interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
  /** How much tint covers the scene, 0 to 1. More tint, steadier contrast for words. */
  tint?: number;
  /** How much the scene is frosted, in px. */
  blur?: number;
  /** Repaint on every frame. Left out, it follows the scene: on while it moves, off while it rests. */
  live?: boolean;
}

/** One body of glass that holds a cluster of controls. It stays still under the pointer. */
export function SceneGlass({ children, tint = GLASS_TINT.symbols, blur = 4, live, className = '', ...rest }: SurfaceProps) {
  const moving = useSceneMoving();
  // A tier that cannot afford the scene behind its glass has tinted glass, which looks at nothing.
  const tinted = useTintedGlass();
  return (
    <div data-glass-host="" className={`relative isolate ${PLAIN} ${className}`} {...rest}>
      <GlassLayer material={tinted ? 'tinted' : 'clear'} tint={tint} blur={blur} live={!tinted && (live ?? moving)} swell={false} />
      {children}
    </div>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children?: ReactNode;
  tint?: number;
  /** Repaint on every frame. Left out, it follows the scene. */
  live?: boolean;
}

/**
 * A single glass button over the scene. It swells under the pointer, as the kit's buttons do. One
 * that stays pressed (`aria-pressed`) shows it in the colour of its symbol.
 */
export function SceneGlassButton({ children, tint = GLASS_TINT.symbols, live, className = '', type = 'button', ...rest }: ButtonProps) {
  const moving = useSceneMoving();
  const tinted = useTintedGlass();
  return (
    <button
      type={type}
      data-glass-host=""
      className={`relative isolate inline-grid size-12 shrink-0 place-items-center rounded-full text-fg aria-pressed:text-accent ${PLAIN} ${className}`}
      {...rest}
    >
      <GlassLayer material={tinted ? 'tinted' : 'clear'} tint={tint} live={!tinted && (live ?? moving)} pull={false} />
      {children}
    </button>
  );
}
