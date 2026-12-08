import { lazy, Suspense } from 'react';
import { DuetMark } from '@/components/DuetMark';
import { StageView } from '@/stage/StageView';
import { Waiting, WaitingFor } from '@/stage/WaitingLine';

// The workbench brings the engine with it, so it loads apart from the page.
const Workbench = lazy(() => import('@/workbench/Workbench'));

export function App() {
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-screen">
      <StageView seated />
      {/* What the page is waiting for is said over the scene, whatever it is: nothing takes long with nothing said. */}
      <Waiting />
      {/* As high as the row of buttons across from it, so that the name and the buttons stand on one line. */}
      <header className="absolute top-0 left-0 z-10 flex h-[88px] items-center gap-3 px-5" data-page-name="">
        <DuetMark />
        {/* In a window as narrow as a phone the row of buttons needs the room: the mark stands for the name, which is still read out. */}
        <span className="text-lead font-medium text-fg max-sm:sr-only">Remulator</span>
      </header>
      <Suspense fallback={<WaitingFor id="controls" what="Loading the controls" />}>
        <Workbench />
      </Suspense>
    </main>
  );
}
