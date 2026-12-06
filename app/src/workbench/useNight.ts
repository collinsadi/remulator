import type { NightConfig } from '@remulator/engine';
import { useEffect, useRef, useState } from 'react';
import { createClient, workerPort, type EngineClient, type OpenNight } from '@/engine/client';

export type NightState =
  { status: 'loading' } | { status: 'ready'; night: OpenNight; client: EngineClient } | { status: 'failed'; message: string };

/** Starts the engine in a Worker of its own and opens a night in it. The engine is closed when the view goes. */
export function useNight(config: NightConfig): NightState {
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

  return state;
}
