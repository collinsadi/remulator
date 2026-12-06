import type { NightConfig, UserEvent } from '@remulator/engine';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, workerPort, type EngineClient, type OpenNight } from '@/engine/client';

export type NightState =
  { status: 'loading' } | { status: 'ready'; night: OpenNight; client: EngineClient } | { status: 'failed'; message: string };

export interface NightHandle {
  state: NightState;
  /** The same night with one more event: a what-if. Nothing before the event changes. */
  add(event: UserEvent): void;
}

/** Starts the engine in a Worker of its own and opens a night in it. The engine is closed when the view goes. */
export function useNight(config: NightConfig): NightHandle {
  const [state, setState] = useState<NightState>({ status: 'loading' });
  const client = useRef<EngineClient | null>(null);

  useEffect(() => {
    let left = false;
    const engine = createClient(workerPort());
    client.current = engine;
    engine.open(config).then(
      (night) => {
        if (!left) setState({ status: 'ready', night, client: engine });
      },
      (error: unknown) => {
        if (!left) setState({ status: 'failed', message: error instanceof Error ? error.message : String(error) });
      }
    );
    return () => {
      left = true;
      engine.close();
    };
  }, [config]);

  const add = useCallback((event: UserEvent) => {
    const engine = client.current;
    if (!engine) return;
    engine.branch(event).then(
      (night) => setState({ status: 'ready', night, client: engine }),
      (error: unknown) => setState({ status: 'failed', message: error instanceof Error ? error.message : String(error) })
    );
  }, []);

  return { state, add };
}
