import { lazy, Suspense } from 'react';
import { DuetMark } from '@/components/DuetMark';
import { StageView } from '@/stage/StageView';

// The workbench brings the engine with it, so it loads apart from the page.
const Workbench = lazy(() => import('@/workbench/Workbench'));

export function App() {
  return (
    <main className="relative h-dvh w-full overflow-hidden bg-screen">
      <StageView />
      <header className="absolute top-0 left-0 z-10 flex items-center gap-3 p-5">
        <DuetMark />
        <span className="text-[17px] font-medium tracking-[-0.01em] text-fg">Remulator</span>
      </header>
      <Suspense fallback={null}>
        <Workbench />
      </Suspense>
    </main>
  );
}
