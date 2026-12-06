import { Cloud, Columns2, ListChecks, MessageCircle, Moon, Play, Radio, Settings, Share2, User, type LucideIcon } from 'lucide-react';
import { SceneGlass, SceneGlassButton } from '@/glass/SceneGlass';
import { StageView } from '@/stage/StageView';
import { busyScene } from './props';

/**
 * How the controls are drawn: as glass that repaints with the scene (`live`), as glass that keeps
 * the picture it took (`still`), with the plain look (`plain`), or not at all (`none`).
 */
export type BenchMode = 'live' | 'still' | 'plain' | 'none';

const DOCK: [string, LucideIcon][] = [
  ['Sleeper', User],
  ['Band', Radio],
  ['Night', Moon],
  ['Dreams', Cloud],
  ['Score', ListChecks]
];
const CORNER: [string, LucideIcon][] = [
  ['Compare', Columns2],
  ['Share', Share2],
  ['Copilot', MessageCircle],
  ['Settings', Settings]
];

const Glyph = ({ as: Icon, size = 20 }: { as: LucideIcon; size?: number }) => <Icon size={size} strokeWidth={1.7} aria-hidden />;

export function Bench({ mode }: { mode: BenchMode }) {
  // `still` keeps the glass from repainting; the other modes let it follow the scene.
  const live = mode === 'still' ? false : undefined;
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-screen">
      <StageView motion populate={busyScene} />
      {mode !== 'none' && (
        <>
          <div className="absolute top-5 right-5 z-10 flex gap-2">
            {CORNER.map(([label, icon]) => (
              <SceneGlassButton key={label} aria-label={label} live={live}>
                <Glyph as={icon} />
              </SceneGlassButton>
            ))}
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-28 z-10 flex justify-center px-6">
            <SceneGlass live={live} className="pointer-events-auto flex w-full max-w-[880px] items-center gap-3 rounded-3xl p-3">
              <button
                type="button"
                aria-label="Play"
                className="grid size-12 flex-none place-items-center rounded-full bg-accent text-on-accent"
              >
                <Glyph as={Play} />
              </button>
              {/* Where the night's hypnogram goes: data sits on an opaque ground, never on the glass. */}
              <div className="h-12 flex-1 rounded-2xl bg-night" />
              <span className="px-3 text-[15px] font-medium tabular-nums text-fg">23:42</span>
            </SceneGlass>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-6 z-10 flex justify-center px-6">
            <SceneGlass
              live={live}
              role="toolbar"
              aria-label="Sections"
              className="pointer-events-auto flex items-center gap-1 rounded-full p-2"
            >
              {DOCK.map(([label, icon]) => (
                <button
                  key={label}
                  type="button"
                  className="flex h-12 items-center gap-2 rounded-full px-4 text-[15px] font-medium text-fg hover:bg-white/10"
                >
                  <Glyph as={icon} />
                  {label}
                </button>
              ))}
            </SceneGlass>
          </div>
        </>
      )}
    </main>
  );
}
