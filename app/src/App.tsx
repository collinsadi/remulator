import { lazy, Suspense, useEffect, useState } from 'react';
import { DuetMark } from '@/components/DuetMark';
import { keepOnShow, ratWasOnShow } from '@/lib/visited';
import { isDayLink } from '@/rat/is-day';
import { StageView } from '@/stage/StageView';
import { Waiting, WaitingFor } from '@/stage/WaitingLine';

// The workbench brings the engine with it, so it loads apart from the page.
const Workbench = lazy(() => import('@/workbench/Workbench'));
// A rat's day has a bench and an engine of its own, which load only when a rat is on show.
const RatBench = lazy(() => import('@/rat/RatBench'));

/** What is on show: a person's night, beginning with a sleeper where one was chosen on the rat's bench; or a rat's day. */
type Bench = { rat: false; sleeper?: string } | { rat: true };

/** A link to a day opens the rat's bench, and any other link a person's night. Without one, it is as the last visit left it. */
function firstBench(): Bench {
  if (isDayLink(location.hash)) return { rat: true };
  return { rat: location.hash === '' && ratWasOnShow() };
}

/** The address no longer names what was on show: what replaces it writes its own. */
function clearAddress(): void {
  history.replaceState(null, '', location.pathname + location.search);
}

export function App() {
  const [bench, setBench] = useState<Bench>(firstBench);
  useEffect(() => keepOnShow(bench.rat), [bench.rat]);
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-screen">
      {/* Until a rat and its cage are drawn, its day is shown in a plain dark room: the bedroom is not set out for it. */}
      {!bench.rat && <StageView seated />}
      {/* What the page is waiting for is said over the scene, whatever it is: nothing takes long with nothing said. */}
      <Waiting />
      {/* As high as the row of buttons across from it, so that the name and the buttons stand on one line. */}
      <header className="absolute top-0 left-0 z-10 flex h-[88px] items-center gap-3 px-5" data-page-name="">
        <DuetMark />
        {/* In a window as narrow as a phone the row of buttons needs the room: the mark stands for the name, which is still read out. */}
        <span className="text-lead font-medium text-fg max-sm:sr-only">Remulator</span>
      </header>
      <Suspense fallback={<WaitingFor id="controls" what="Loading the controls" />}>
        {bench.rat ? (
          <RatBench
            onPerson={(sleeper) => {
              clearAddress();
              setBench({ rat: false, sleeper });
            }}
          />
        ) : (
          <Workbench
            sleeper={bench.sleeper}
            onRat={() => {
              clearAddress();
              setBench({ rat: true });
            }}
          />
        )}
      </Suspense>
    </main>
  );
}
