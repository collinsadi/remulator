import type { NightConfig } from '@remulator/engine';
import { useEffect, useRef, useState } from 'react';
import { createClient, workerPort, type EngineClient, type OpenNight } from '@/engine/client';

export type NightState =
  | { status: 'loading' }
  /**
   * `settled` is false while a newer night is being made and this one is still shown. `made` counts
   * the nights the engine has made for this page, what-ifs among them: a change that only alters
   * how the night is listened to leaves it as it was. `config` is the configuration the night on
   * show was made for: in the moment a newer one is asked for, before it is being made, not that one.
   */
  | { status: 'ready'; night: OpenNight; client: EngineClient; settled: boolean; made: number; config: NightConfig }
  /** The engine stopped, or could not make the night. `restart` starts a new engine and asks again. */
  | { status: 'failed'; message: string; restart(): void };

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
  const made = useRef(0);
  // Counted up to start the engine afresh after it has stopped.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const engine = createClient(workerPort());
    client.current = engine;
    return () => {
      client.current = null;
      opened.current = null;
      engine.close();
    };
  }, [attempt]);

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
    const making = added ? engine.branch(added) : engine.open(config);
    making.then(
      (night) => {
        made.current += 1;
        if (!left) setState({ status: 'ready', night, client: engine, settled: true, made: made.current, config });
      },
      (error: unknown) => {
        if (left) return;
        const restart = (): void => {
          setState({ status: 'loading' });
          setAttempt((now) => now + 1);
        };
        setState({ status: 'failed', message: error instanceof Error ? error.message : String(error), restart });
      }
    );
    return () => {
      left = true;
    };
  }, [config, attempt]);

  return state;
}

/** True when two configurations differ in nothing, or only in the events that follow those of the first. */
function sameNight(before: NightConfig, after: NightConfig): boolean {
  const rest = (config: NightConfig): string => JSON.stringify({ ...config, events: [] });
  return rest(before) === rest(after) && JSON.stringify(after.events.slice(0, before.events.length)) === JSON.stringify(before.events);
}
