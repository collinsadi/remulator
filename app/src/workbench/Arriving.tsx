// How the sleeper's 3D is arriving. While its files come: how much of them is here, and a way
// to stop them. Once stopped: that what is seen is a still, and a way to fetch them after all.
// Nothing, once they are here.
import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Icon } from '@/components/Icon';
import { letArrive, onArrival, type Arrival } from '@/stage/asked';
import { arrivalWords } from './arrival';

export function Arriving() {
  const [arrival, setArrival] = useState<Arrival>(null);
  useEffect(() => onArrival(setArrival), []);
  if (!arrival) return null;
  const words = arrival.state === 'coming' ? arrivalWords(arrival.come, arrival.all) : null;
  const press = words ? 'Stop loading the 3D scene' : 'Load the 3D scene';
  return (
    <div
      data-arriving={arrival.state}
      className="order-last flex max-w-[340px] items-center gap-2 rounded-tile bg-night py-0.5 pr-0.5 pl-3.5 text-label text-fg-soft sm:order-none"
    >
      {words ? (
        <span
          role="progressbar"
          aria-label="Loading the 3D scene"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={words.share}
          aria-valuetext={words.said}
          className="flex items-center gap-2"
        >
          <span aria-hidden="true">The 3D scene</span>
          <span aria-hidden="true" className="text-fg tabular-nums">
            {words.seen}
          </span>
        </span>
      ) : (
        <span role="status">The 3D scene is not loaded. This is a still.</span>
      )}
      <button
        type="button"
        aria-label={press}
        title={press}
        data-action={words ? 'stop-arriving' : 'let-arrive'}
        onClick={() => letArrive(!words)}
        className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:text-fg"
      >
        <Icon as={words ? X : Download} size={14} />
      </button>
    </div>
  );
}
