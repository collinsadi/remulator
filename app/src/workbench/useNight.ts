import type { NightConfig } from '@remulator/engine';
import { useEffect, useRef, useState } from 'react';
import { createClient, workerPort, type EngineClient, type OpenNight } from '@/engine/client';

export type NightState =
  | { status: 'loading' }
  /** `settled` is false while a newer night is being made and this one is still shown. */
  | { status: 'ready'; night: OpenNight; client: EngineClient; settled: boolean }
  | { status: 'failed'; message: string };

/**
 * Starts the engine in a Worker of its own and keeps the night of a configuration open in it. A
 * configuration that only adds to the events of the one before is a what-if of the same night:
 * nothing before the new event is made again. Anything else is a new night. The engine is closed
 * when the view goes.
 */
export function useNight(config: NightConfig): NightState {
  const [state, setState] = useState<NightState>({ status: 'loading' });
  const client = useRef<EngineClient | null>(null);
  const opened = useRef<NightConfig | null>(null);

  useEffect(() => {
    const engine = createClient(workerPort());
    client.current = engine;
    return () => {
      client.current = null;
      opened.current = null;
      engine.close();
    };
  }, []);

  useEffect(() => {
    const engine = client.current;
    if (!engine) return;
    let left = false;
    const before = opened.current;
    opened.current = config;
    setState((now) => (now.status === 'ready' ? { ...now, settled: false } : { status: 'loading' }));

    // One more event on the night that is open: a branch of it.
    const added =
      before && sameNight(before, config) && config.events.length === before.events.length + 1 ? config.events.at(-1) : undefined;
    const made = added ? engine.branch(added) : engine.open(config);
    made.then(
      (night) => {
        if (!left) setState({ status: 'ready', night, client: engine, settled: true });
      },
      (error: unknown) => {
        if (!left) setState({ status: 'failed', message: error instanceof Error ? error.message : String(error) });
      }
    );
    return () => {
      left = true;
    };
  }, [config]);

  return state;
}

/** True when two configurations differ in nothing, or only in the events that follow those of the first. */
function sameNight(before: NightConfig, after: NightConfig): boolean {
  const rest = (config: NightConfig): string => JSON.stringify({ ...config, events: [] });
  return rest(before) === rest(after) && JSON.stringify(after.events.slice(0, before.events.length)) === JSON.stringify(before.events);
}
