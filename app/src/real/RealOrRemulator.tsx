// Real or Remulator: a page of 30 seconds recorded in a sleep laboratory, beside one the engine made
// through its copy of the same laboratory, both of one stage; and the question of which is real. Each
// pair is told once it is chosen, and counted in this browser. The real pages come with the site, and
// the engine's night is made here: once the page is open, more pairs need no network.
import { deviceById, type NightView, type Stage } from '@remulator/engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient, workerPort, type EngineClient } from '@/engine/client';
import { stageInWords } from '@/explain/plain';
import { coloursOf } from '@/traces/colours';
import { drawTraces } from '@/traces/draw';
import { layoutTraces, RULER_HEIGHT, type TraceChannel } from '@/traces/layout';
import {
  dealt,
  draw,
  fetchExcerpts,
  forgetTold,
  keepTold,
  keptTold,
  MADE_DEVICE,
  MADE_SEED,
  madeConfig,
  madeLens,
  pairOf,
  STAGES,
  tallyOf,
  tallyWords,
  type Excerpts,
  type Pair,
  type Told
} from './pairs';

/** How tall each row of a page is drawn, in pixels. */
const ROW = 44;
const SECONDS = 30;
/** The seconds of a page along its foot, from its start. */
const sinceStart = (second: number): string => `${Math.round(second)} s`;

const BUTTON = 'h-12 rounded-full px-5 text-body font-medium disabled:opacity-40';
const PLAIN = `${BUTTON} bg-track text-fg hover:bg-track-raised`;
const MAIN = `${BUTTON} bg-accent text-on-accent hover:bg-accent-hover`;
/** A way elsewhere, or something done to the count: as large as a button, and as quiet. */
const PILL = 'inline-flex h-11 items-center rounded-full bg-track px-4 text-small font-medium text-fg hover:bg-track-raised';

interface Made {
  client: EngineClient;
  view: NightView;
  stages: readonly Stage[];
}

interface Shown {
  pair: Pair;
  /** The samples of each channel of the real page and of the engine's, in the order of the channels shown. */
  real: readonly Float32Array[];
  made: readonly Float32Array[];
}

export function RealOrRemulator() {
  const [excerpts, setExcerpts] = useState<Excerpts | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  // How many pairs have been shown, and whether the next is being drawn: until it is, nothing can be chosen.
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<'a' | 'b' | null>(null);
  const [told, setTold] = useState<readonly Told[]>(() => keptTold());
  // The real pages in an order of their own, each once before any again; and the engine's pages shown so far.
  const order = useRef<{ pages: number[]; at: number }>({ pages: [], at: 0 });
  const seen = useRef(new Set<number>());

  // The real pages are fetched and the engine's night made, side by side.
  useEffect(() => {
    let left = false;
    const client = createClient(workerPort());
    fetchExcerpts().then(
      (fetched) => !left && setExcerpts(fetched),
      () => !left && setFailed('The real pages could not be fetched. Load the page again to try once more.')
    );
    client.open(madeConfig()).then(
      (night) => !left && setMade({ client, view: night.view, stages: night.view.timeline().stages }),
      () => !left && setFailed('The engine could not make its night. Load the page again to try once more.')
    );
    return () => {
      left = true;
      client.close();
    };
  }, []);

  // The channels a page shows, as the engine's laboratory lists them.
  const channels = useMemo<TraceChannel[]>(() => {
    if (!excerpts) return [];
    const device = deviceById(MADE_DEVICE);
    return excerpts.channels.map((label) => {
      const { kind, unit, rate } = device.channels.find((channel) => channel.label === label)!;
      return { label, kind, unit, rate };
    });
  }, [excerpts]);

  const next = useCallback(async (): Promise<void> => {
    if (!excerpts || !made) return;
    setBusy(true);
    for (let tries = 0; tries < excerpts.epochs.length; tries += 1) {
      if (order.current.at >= order.current.pages.length) order.current = { pages: dealt(excerpts.epochs.length, draw), at: 0 };
      const real = order.current.pages[order.current.at]!;
      order.current.at += 1;
      const pair = pairOf(excerpts.epochs[real]!.stage, real, made.stages, seen.current, draw);
      if (!pair) continue;
      seen.current.add(pair.made);
      const range = { from: pair.made * SECONDS, to: (pair.made + 1) * SECONDS };
      const block = await made.client.signals(madeLens(madeConfig()), range).catch(() => null);
      if (!block) {
        setFailed('The engine could not draw its page. Load the page again to try once more.');
        return;
      }
      const found = new Map<string, Float32Array>();
      for (const stream of block.streams) stream.channels.forEach((label, index) => found.set(label, stream.data[index]!));
      setShown({ pair, real: excerpts.samples[real]!, made: excerpts.channels.map((label) => found.get(label)!) });
      setChosen(null);
      setCount((now) => now + 1);
      setBusy(false);
      return;
    }
    setFailed('The engine’s night holds none of the stages of the real pages.');
  }, [excerpts, made]);

  // The first pair, once both are there.
  const started = useRef(false);
  useEffect(() => {
    if (!excerpts || !made || started.current) return;
    started.current = true;
    void next();
  }, [excerpts, made, next]);

  const choose = (page: 'a' | 'b'): void => {
    if (!shown || chosen || busy) return;
    keepTold({ at: Date.now(), stage: shown.pair.stage, right: (page === 'a') === shown.pair.realFirst });
    setTold(keptTold());
    setChosen(page);
  };

  const tally = tallyOf(told);
  const pair = shown?.pair ?? null;
  const realPage = pair ? (pair.realFirst ? 'a' : 'b') : null;
  const right = chosen !== null && chosen === realPage;
  const ready = shown !== null && channels.length > 0;

  return (
    <main className="mx-auto grid w-full max-w-[1400px] gap-4 px-4 pt-5 pb-10 text-fg" data-real-or-remulator="">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <div className="grid gap-1">
          <h1 className="text-title font-medium">Real or Remulator</h1>
          <p className="max-w-[760px] text-small text-fg-soft">
            Two pages of 30 seconds, scored as one stage. One was recorded from a sleeper in a sleep laboratory. The engine made the other,
            through its copy of the same laboratory. Which is real?
          </p>
        </div>
        <a className={PILL} href="../studio/">
          Open the Studio
        </a>
      </header>

      {failed ? (
        <p role="alert" className="rounded-tile border border-line bg-tile px-3.5 py-3 text-small text-fg">
          {failed}
        </p>
      ) : !ready ? (
        <p role="status" className="flex min-h-11 items-center rounded-tile bg-night px-3.5 text-label text-fg-soft" data-waiting="pair">
          {!excerpts ? 'Fetching the real pages' : !made ? 'The engine is making its night' : 'Drawing the pages'}
        </p>
      ) : (
        <section className="grid gap-3" aria-label="The pair" aria-busy={busy} data-pair={count} data-ready={busy ? undefined : ''}>
          <p className="text-small text-fg-soft" data-both={pair!.stage}>
            Both pages: <span className="font-medium text-fg">{stageInWords(pair!.stage)}</span>
          </p>
          {(['a', 'b'] as const).map((page) => {
            const real = page === realPage;
            const told = chosen !== null;
            const stage = real ? excerpts!.epochs[pair!.real]!.stage : made!.stages[pair!.made]!;
            return (
              <figure
                key={page}
                className="grid gap-1.5"
                data-page={page}
                data-real={told && real ? '' : undefined}
                data-stage={told ? stage : undefined}
              >
                <figcaption className="flex flex-wrap items-baseline gap-x-2 text-small">
                  <span className="font-medium text-fg">{page.toUpperCase()}</span>
                  {told && (
                    <span className="text-fg-soft">
                      {real
                        ? `Real. Recorded in a sleep laboratory: the night of a ${excerpts!.night.sex === 'female' ? 'woman' : 'man'} of ${excerpts!.night.age}, scored ${stage} by the dataset’s own scorers.`
                        : `Remulator. Made by the engine: a ${made!.view.config.sleeper.sex === 'female' ? 'woman' : 'man'} of ${made!.view.config.sleeper.age}, seed ${MADE_SEED}, through its copy of the same laboratory; ${stage} by its rules.`}
                    </span>
                  )}
                </figcaption>
                <Page channels={channels} data={page === realPage ? shown!.real : shown!.made} name={page.toUpperCase()} />
              </figure>
            );
          })}
          <div className="flex flex-wrap items-center gap-2.5" data-choices="">
            {chosen === null ? (
              <>
                <button type="button" className={PLAIN} onClick={() => choose('a')} disabled={busy} data-choose="a">
                  A is real
                </button>
                <button type="button" className={PLAIN} onClick={() => choose('b')} disabled={busy} data-choose="b">
                  B is real
                </button>
              </>
            ) : (
              <>
                <p role="status" className="text-body font-medium" data-told={right ? 'right' : 'wrong'}>
                  {right ? `Right: ${realPage!.toUpperCase()} is real.` : `Not this time: ${realPage!.toUpperCase()} is real.`}
                </p>
                <button type="button" className={MAIN} onClick={() => void next()} disabled={busy} data-next="">
                  Another pair
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <section
        className="grid gap-1.5 rounded-tile border border-line bg-tile px-3.5 py-3"
        data-tally=""
        data-pairs={tally.pairs}
        data-right={tally.right}
      >
        <h2 className="text-small font-medium">Your count</h2>
        <p className="text-small text-fg-soft">{tallyWords(tally)}</p>
        {tally.pairs > 0 && (
          <>
            <table className="w-fit text-label text-fg-2 tabular-nums">
              <caption className="sr-only">The real page chosen, by stage</caption>
              <thead>
                <tr>
                  <th scope="col" className="pr-5 text-left font-medium">
                    Stage
                  </th>
                  <th scope="col" className="pr-5 text-right font-medium">
                    Pairs
                  </th>
                  <th scope="col" className="text-right font-medium">
                    Real chosen
                  </th>
                </tr>
              </thead>
              <tbody>
                {STAGES.filter((stage) => tally.byStage[stage].pairs > 0).map((stage) => (
                  <tr key={stage} data-tally-stage={stage}>
                    <th scope="row" className="pr-5 text-left font-normal">
                      {stage}
                    </th>
                    <td className="pr-5 text-right">{tally.byStage[stage].pairs}</td>
                    <td className="text-right">{tally.byStage[stage].right}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-label text-fg-2">The count is kept in this browser only.</p>
            <button
              type="button"
              className={`${PILL} w-fit`}
              onClick={() => {
                forgetTold();
                setTold([]);
              }}
              data-forget=""
            >
              Start the count again
            </button>
          </>
        )}
      </section>

      {excerpts && (
        <footer className="grid max-w-[900px] gap-2" data-credit="">
          <p className="text-label text-fg-2">
            The real pages are from {excerpts.source.name} (OpenNeuro {excerpts.source.accession}, version {excerpts.source.version}, doi{' '}
            {excerpts.source.doi}), released under {excerpts.source.licence}: {excerpts.epochs.length} pages of one night,{' '}
            {excerpts.epochs.length / STAGES.length} of each stage as its scorers scored them, through the filters of the engine’s copy of
            that laboratory. Every other page is simulated.
          </p>
          <a className={`${PILL} w-fit`} href={excerpts.source.url} target="_blank" rel="noreferrer">
            The dataset, on OpenNeuro
          </a>
        </footer>
      )}
    </main>
  );
}

/** A page of traces, drawn as the Studio draws one: one row a channel, negative up, a line each second. */
function Page({ channels, data, name }: { channels: readonly TraceChannel[]; data: readonly Float32Array[]; name: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const height = channels.length * ROW + RULER_HEIGHT;

  useEffect(() => {
    const element = frame.current!;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current!;
    if (width === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    const context = element.getContext('2d', { alpha: false })!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const layout = layoutTraces(channels, width, height, SECONDS);
    drawTraces(context, layout, { seconds: SECONDS, data, from: 0, clock: sinceStart }, coloursOf(element), ratio);
  }, [channels, data, width, height]);

  return (
    <div ref={frame} className="overflow-hidden rounded-tile border border-line bg-night" style={{ height }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Page ${name}: ${channels.map((channel) => channel.label).join(', ')}, over 30 seconds`}
        className="block h-full w-full"
      />
    </div>
  );
}
