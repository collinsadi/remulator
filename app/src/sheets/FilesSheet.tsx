// The night as files, to open in another program: what a device recorded, with the stages and the
// events noted in it; the hypnogram and the events as tables; and the scenario that makes the
// same night again. Each is made by an engine of its own, so the night on show plays on, and a
// recording goes on being made with the sheet closed.
import { Cable, Download, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CATALOGUE, deviceById } from '@remulator/engine';
import { Icon } from '@/components/Icon';
import { makeRecording, makeTables, type Making } from '@/engine/files';
import type { FileFormat, Tables } from '@/engine/protocol';
import { save, sizeInWords } from '@/lib/save';
import { fileNameOf, scenarioOf } from '@/session/scenario';
import { configOf, hoursInBed, lensOf, type Setup } from '@/session/setup';
import { ChoiceRow, PickRow, Row } from '@/ui/controls';
import { Aside } from '@/ui/Hint';
import { Sheet } from '@/ui/Sheet';

interface FilesSheetProps {
  open: boolean;
  onClose(): void;
  /** The night on show. */
  setup: Setup;
  /** Opens the live stream, for a program that reads the night as it goes. */
  onStream(): void;
}

type Made =
  | { status: 'ready' }
  | { status: 'making'; share: number }
  | { status: 'saved'; name: string; bytes: number }
  | { status: 'stopped' }
  | { status: 'failed'; message: string };

const FORMATS: { value: FileFormat; label: string }[] = [
  { value: 'edf', label: 'EDF+' },
  { value: 'bdf', label: 'BDF+' }
];
const EXTENSION: Record<FileFormat, string> = { edf: 'edf', bdf: 'bdf' };
const DEVICES = CATALOGUE.map((device) => ({ value: device.id, label: device.name }));
const BUTTON = 'flex h-11 items-center gap-2 rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised';

/** About how large a recording will be: every sample of every channel, at two bytes in EDF+ and three in BDF+. Its notes add a little. */
const sizeOf = (deviceId: string, format: FileFormat, seconds: number): number =>
  seconds * deviceById(deviceId).channels.reduce((sum, channel) => sum + channel.rate, 0) * (format === 'edf' ? 2 : 3);

/** What became of a file, in a sentence: said politely to a screen reader as it changes. */
function saidOf(made: Made, what: string): string {
  if (made.status === 'saved') return `Saved as ${made.name}, ${sizeInWords(made.bytes)}.`;
  if (made.status === 'stopped') return 'Stopped. Nothing was saved.';
  if (made.status === 'failed') return `The ${what} could not be made: ${made.message}`;
  return '';
}

export function FilesSheet({ open, onClose, setup, onStream }: FilesSheetProps) {
  // The device is the band on show until another is chosen.
  const [chosen, setChosen] = useState<string | null>(null);
  const [format, setFormat] = useState<FileFormat>('edf');
  const [recording, setRecording] = useState<Made>({ status: 'ready' });
  const [table, setTable] = useState<Made>({ status: 'ready' });
  const making = useRef<Making<Blob> | null>(null);
  const deviceId = chosen ?? setup.deviceId;
  const seconds = hoursInBed(setup.night) * 3600;

  // Leaving the Studio stops a recording on its way.
  useEffect(() => {
    const held = making;
    return () => held.current?.stop();
  }, []);

  const record = (): void => {
    const name = fileNameOf(setup, `${deviceId}.${EXTENSION[format]}`);
    const job = makeRecording(configOf(setup), lensOf(setup, deviceId), format, (done, of) =>
      setRecording({ status: 'making', share: done / of })
    );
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

  const saveTable = (which: keyof Pick<Tables, 'hypnogram' | 'events'>): void => {
    const name = fileNameOf(setup, `${which}.csv`);
    setTable({ status: 'making', share: 0 });
    makeTables(configOf(setup)).done.then(
      (tables) => {
        const file = new Blob([tables[which]], { type: 'text/csv' });
        save(file, name);
        setTable({ status: 'saved', name, bytes: file.size });
      },
      (error: unknown) => setTable({ status: 'failed', message: error instanceof Error ? error.message : String(error) })
    );
  };

  const saveScenario = (): void => {
    const name = fileNameOf(setup, 'scenario.json');
    const file = new Blob([scenarioOf(setup, location.origin + location.pathname)], { type: 'application/json' });
    save(file, name);
    setTable({ status: 'saved', name, bytes: file.size });
  };

  const busy = recording.status === 'making';
  const share = recording.status === 'making' ? recording.share : 0;
  return (
    <Sheet open={open} onClose={onClose} title="Files" about="This night as files, to open in another program.">
      <div data-files-recording="">
        <PickRow
          label="A recording"
          does="What one device recorded through the night, by its own clock, with the stages and the events noted in it."
          value={deviceId}
          options={DEVICES}
          onChange={setChosen}
        />
        <ChoiceRow<FileFormat>
          label="Its samples"
          does="EDF+ keeps 16 bits of each, and most programs read it. BDF+ keeps 24."
          value={format}
          options={FORMATS}
          onChange={setFormat}
        />
        <div className="flex flex-wrap items-center gap-3 pb-3.5">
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
          <Aside
            look="min-w-[200px] flex-1 text-label text-fg-2"
            more="The night goes on playing while it is made, and it goes on being made with this sheet closed."
            about="About making it"
            name="files-size"
          >
            About {sizeInWords(sizeOf(deviceId, format, seconds))}, made here.
          </Aside>
        </div>
        <p role="status" className="text-small text-fg" data-files-said="recording">
          {saidOf(recording, 'recording')}
        </p>
      </div>

      <div data-files-tables="">
        <Row
          label="Tables"
          does="As CSV, which a spreadsheet opens: a row for each 30 seconds in the hypnogram, and in the events a row for each event but the heartbeats and the breaths."
        >
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => saveTable('hypnogram')} className={BUTTON} data-files-save="hypnogram">
              <Icon as={Download} />
              The hypnogram
            </button>
            <button type="button" onClick={() => saveTable('events')} className={BUTTON} data-files-save="events">
              <Icon as={Download} />
              The events
            </button>
          </div>
        </Row>
        <Row
          label="The scenario"
          does="The sleeper, the night and all that was done in it, as JSON: what a link to this night carries, written out to be read."
        >
          <button type="button" onClick={saveScenario} className={BUTTON} data-files-save="scenario">
            <Icon as={Download} />
            The scenario
          </button>
        </Row>
        <p role="status" className="text-small text-fg" data-files-said="tables">
          {table.status === 'making' ? 'Making it…' : saidOf(table, 'table')}
        </p>
      </div>

      <Row label="Live" does="The night as it goes, sample by sample, to a program on this computer.">
        <button type="button" onClick={onStream} className={BUTTON} data-files-stream="">
          <Icon as={Cable} />
          Stream it
        </button>
      </Row>
    </Sheet>
  );
}
