import type { NightConfig } from '@remulator/engine';
import { useEffect, useRef, useState } from 'react';
import { createClient, workerPort, type EngineClient, type OpenNight } from './client';

export type BesideState =
  | { status: 'none' }
  | { status: 'making' }
  | { status: 'ready'; night: OpenNight }
  /** The engine stopped, or could not make the night. `again` starts a new engine and asks once more. */
  | { status: 'failed'; message: string; again(): void };

/** A state as it is kept: what is made, or failed to be made, is kept with the night it was asked for. */
export type HeldState = { status: 'none' } | (Exclude<BesideState, { status: 'none' }> & { of: NightConfig });

/**
 * What is told of the other night. A night made for one configuration, or a failure to make it, is
 * never told as another's: from the moment another night is wanted until it is made, it is being
 * made. Without this, a sheet would show one night's figures under the next one's name, and say
 * they were ready, until the engine was asked for the next.
 */
export function toldOf(held: HeldState, config: NightConfig | null): BesideState {
  return held.status !== 'none' && held.of !== config ? { status: 'making' } : held;
}

/**
 * A second night, made beside the one on show. It has an engine of its own, in a Worker of its
 * own: the night on show stays open in the first, and goes on playing. The engine is started when
 * a night is first asked for and closed when none is (`config` is null) or the view goes.
 */
export function useBeside(config: NightConfig | null): BesideState {
  const [state, setState] = useState<HeldState>({ status: 'none' });
  const client = useRef<EngineClient | null>(null);
  const [attempt, setAttempt] = useState(0);
  const wanted = config !== null;

  // The engine is there for as long as a night is wanted.
  useEffect(() => {
    if (!wanted) return;
    const engine = createClient(workerPort());
    client.current = engine;
    return () => {
      client.current = null;
      engine.close();
      setState({ status: 'none' });
    };
  }, [wanted, attempt]);

  useEffect(() => {
    const engine = client.current;
    if (!engine || !config) return;
    let left = false;
    setState({ status: 'making', of: config });
    engine.open(config).then(
      (night) => {
        if (!left) setState({ status: 'ready', night, of: config });
      },
      (error: unknown) => {
        if (left) return;
        setState({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
          again: () => setAttempt((now) => now + 1),
          of: config
        });
      }
    );
    return () => {
      left = true;
    };
  }, [config, attempt]);

  return toldOf(state, config);
}
