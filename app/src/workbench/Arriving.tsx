// A sleeper's 3D that the visitor has stopped while its files came: that what is seen is a still,
// and a way to fetch them after all. While the files come, the line over the scene says how much
// of them is here, and has the way to stop them (`stage/WaitingLine.tsx`). Nothing, once they are here.
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Icon } from '@/components/Icon';
import { letArrive, onArrival, type Arrival } from '@/stage/asked';

export function Arriving() {
  const [arrival, setArrival] = useState<Arrival>(null);
  useEffect(() => onArrival(setArrival), []);
  if (arrival?.state !== 'stopped') return null;
  return (
    <div
      data-arriving="stopped"
      className="order-last flex max-w-[340px] items-center gap-2 rounded-tile bg-night py-0.5 pr-0.5 pl-3.5 text-label text-fg-soft sm:order-none"
    >
      <span role="status">The 3D scene is not loaded. This is a still.</span>
      <button
        type="button"
        aria-label="Load the 3D scene"
        title="Load the 3D scene"
        data-action="let-arrive"
        onClick={() => letArrive(true)}
        className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:text-fg"
      >
        <Icon as={Download} size={14} />
      </button>
    </div>
  );
}
