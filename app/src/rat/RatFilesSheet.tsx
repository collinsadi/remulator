// A rat's day as files, to open in another program: what the implant recorded, with the turns of the light noted in
// it; and the day as tables. Each is made by an engine of its own, so the day on show plays on, and a recording goes on
// being made with the sheet closed.
import { Download, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { makeRatFile, makeRatTables, type Making } from '@/engine/rat-client';
import type { RatDaySetup, RatTables } from '@/engine/rat-protocol';
import { save, sizeInWords } from '@/lib/save';
import { Row } from '@/ui/controls';
import { Aside } from '@/ui/Hint';
import { Sheet } from '@/ui/Sheet';

interface RatFilesSheetProps {
  open: boolean;
  onClose(): void;
  /** The day on show. */
  setup: RatDaySetup;
  /** How large the recording is, in bytes. */
  bytes: number;
}

type Made =
  | { status: 'ready' }
  | { status: 'making'; share: number }
  | { status: 'saved'; name: string; bytes: number }
  | { status: 'stopped' }
  | { status: 'failed'; message: string };

const BUTTON = 'flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised';

/** A file's name, as a person's are named: the sleeper, the day's number, and what it is. */
export function ratFileName(setup: RatDaySetup, what: string): string {
  return `remulator-rat-${setup.seed}-${what}`;
}

/** What became of a file, in a sentence: said politely to a screen reader as it changes. */
function saidOf(made: Made, what: string): string {
  if (made.status === 'saved') return `Saved as ${made.name}, ${sizeInWords(made.bytes)}.`;
  if (made.status === 'stopped') return 'Stopped. Nothing was saved.';
  if (made.status === 'failed') return `The ${what} could not be made: ${made.message}`;
  return '';
}

export function RatFilesSheet({ open, onClose, setup, bytes }: RatFilesSheetProps) {
  const [recording, setRecording] = useState<Made>({ status: 'ready' });
  const [table, setTable] = useState<Made>({ status: 'ready' });
  const making = useRef<Making<Blob> | null>(null);

  // Leaving the bench stops a recording on its way.
  useEffect(() => {
    const held = making;
    return () => held.current?.stop();
  }, []);

  const record = (): void => {
    const name = ratFileName(setup, `${setup.implant.replace(/^rat-/, '')}.edf`);
    const job = makeRatFile(setup, (done, of) => setRecording({ status: 'making', share: done / of }));
    making.current = job;
    setRecording({ status: 'making', share: 0 });
    job.done.then(
      (file) => {
        if (making.current !== job) return;
        making.current = null;
        save(file, name);
        setRecording({ status: 'saved', name, bytes: file.size });
      },
      (error: unknown) => {
        if (making.current !== job) return;
        making.current = null;
        setRecording({ status: 'failed', message: error instanceof Error ? error.message : String(error) });
      }
    );
  };
  const stop = (): void => {
    const job = making.current;
    making.current = null;
    job?.stop();
    setRecording({ status: 'stopped' });
  };

  const saveTable = (which: keyof RatTables): void => {
    const name = ratFileName(setup, `${which}.csv`);
    setTable({ status: 'making', share: 0 });
    makeRatTables(setup).done.then(
      (tables) => {
        const file = new Blob([tables[which]], { type: 'text/csv' });
        save(file, name);
        setTable({ status: 'saved', name, bytes: file.size });
      },
      (error: unknown) => setTable({ status: 'failed', message: error instanceof Error ? error.message : String(error) })
    );
  };

  const busy = recording.status === 'making';
  const share = recording.status === 'making' ? recording.share : 0;
  return (
    <Sheet open={open} onClose={onClose} title="Files" about="This day as files, to open in another program.">
      <div data-files-recording="">
        <Row
          label="The recording"
          does="What the implant recorded through the day, as EDF+, with the turns of the light noted in it. Its stages are for a scorer to find: they are in the tables."
        >
          <div className="flex flex-wrap items-center gap-3">
            {busy ? (
              <>
                <span
                  role="progressbar"
                  aria-label="Making the recording"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(100 * share)}
                  className="flex h-11 items-center gap-2.5 text-small text-fg"
                  data-files-making=""
                >
                  <span aria-hidden="true">Making it</span>
                  <span aria-hidden="true" className="tabular-nums">
                    {Math.round(100 * share)} %
                  </span>
                  <span aria-hidden="true" className="h-1 w-24 shrink-0 overflow-hidden rounded-full bg-track">
                    <span className="block h-full rounded-full bg-fg" style={{ width: `${100 * share}%` }} />
                  </span>
                </span>
                <button type="button" onClick={stop} className={BUTTON} data-files-stop="">
                  <Icon as={Square} />
                  Stop
                </button>
              </>
            ) : (
              <button type="button" onClick={record} className={BUTTON} data-files-save="recording">
                <Icon as={Download} />
                Save the recording
              </button>
            )}
          </div>
        </Row>
        <div className="pb-3.5">
          <Aside
            look="text-label text-fg-2"
            more="The day goes on playing while it is made, and it goes on being made with this sheet closed."
            about="About making it"
            name="rat-files-size"
          >
            About {sizeInWords(bytes)}, made here.
          </Aside>
        </div>
        <p role="status" className="text-small text-fg" data-files-said="recording">
          {saidOf(recording, 'recording')}
        </p>
      </div>

      <div data-files-tables="">
        <Row
          label="Tables"
          does="As CSV, which a spreadsheet opens, a row for each 4 seconds: the stages as the day was made, with the time and the lights; the sleep pressure and how deep the sleep was, which no recording shows; and the stages as the rules score them."
        >
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => saveTable('stages')} className={BUTTON} data-files-save="stages">
              <Icon as={Download} />
              The stages
            </button>
            <button type="button" onClick={() => saveTable('truth')} className={BUTTON} data-files-save="truth">
              <Icon as={Download} />
              The pressure
            </button>
            <button type="button" onClick={() => saveTable('scored')} className={BUTTON} data-files-save="scored">
              <Icon as={Download} />
              As scored
            </button>
          </div>
        </Row>
        <p role="status" className="text-small text-fg" data-files-said="tables">
          {table.status === 'making' ? 'Making it…' : saidOf(table, 'table')}
        </p>
      </div>
    </Sheet>
  );
}
