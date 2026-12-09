import type { NightConfig } from '@remulator/engine';
import { useEffect, useRef, useState } from 'react';
import { createClient, workerPort, type EngineClient, type OpenNight } from './client';

export type BesideState =
  | { status: 'none' }
  | { status: 'making' }
  | { status: 'ready'; night: OpenNight }
  /** The engine stopped, or could not make the night. `again` starts a new engine and asks once more. */
  | { status: 'failed'; message: string; again(): void };

/**
 * A second night, made beside the one on show. It has an engine of its own, in a Worker of its
 * own: the night on show stays open in the first, and goes on playing. The engine is started when
 * a night is first asked for and closed when none is (`config` is null) or the view goes.
 */
export function useBeside(config: NightConfig | null): BesideState {
  const [state, setState] = useState<BesideState>({ status: 'none' });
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
    setState({ status: 'making' });
    engine.open(config).then(
      (night) => {
        if (!left) setState({ status: 'ready', night });
      },
      (error: unknown) => {
        if (left) return;
        setState({
          status: 'failed',
          message: error instanceof Error ? error.message : String(error),
          again: () => setAttempt((now) => now + 1)
        });
      }
    );
    return () => {
      left = true;
    };
  }, [config, attempt]);

  return state;
}
