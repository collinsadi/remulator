// A provider that answers from a script, for tests: no model is ever called. Each call to turn()
// plays the next turn of the script, and every request it was given is kept, as it was sent.

import type { Usage } from '../src/copilot/budget.ts';
import { CopilotError, type Provider, type TurnEvent, type TurnRequest } from '../src/copilot/providers/types.ts';

export type Step =
  | TurnEvent
  /** The call fails here, as a provider's failure would. */
  | { type: 'fail'; error: CopilotError }
  /** The call waits here until the promise settles, or the request is stopped. */
  | { type: 'pause'; until: Promise<void> };

export interface Scripted extends Provider {
  /** Every request, as it was when it was sent. */
  requests: TurnRequest[];
  /** The turns not yet played. */
  left(): number;
}

export const say = (delta: string): Step => ({ type: 'text', delta });
export const call = (id: string, name: string, input: unknown): Step => ({ type: 'tool_call', call: { id, name, input } });
export const used = (change: Partial<Usage>): Step => ({
  type: 'usage',
  usage: { input: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0, output: 0, ...change }
});
export const end = (reason: 'done' | 'tool_calls' | 'length' | 'declined' = 'done'): Step => ({ type: 'end', reason });
export const fail = (kind: CopilotError['kind'], retryAfter: number | null = null): Step => ({
  type: 'fail',
  error: new CopilotError(kind, '', retryAfter)
});

export function scripted(turns: Step[][]): Scripted {
  const script = [...turns];
  const requests: TurnRequest[] = [];
  return {
    id: 'anthropic',
    requests,
    left: () => script.length,
    check: async () => ({ ok: true }),
    async *turn(request) {
      requests.push({ ...request, messages: structuredClone(request.messages) });
      const steps = script.shift();
      if (!steps) throw new Error('The script has no more turns.');
      for (const step of steps) {
        if (request.signal.aborted) throw new DOMException('Stopped', 'AbortError');
        if (step.type === 'fail') throw step.error;
        if (step.type === 'pause') {
          await Promise.race([
            step.until,
            new Promise<void>((_, reject) =>
              request.signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')), { once: true })
            )
          ]);
          continue;
        }
        yield step;
      }
    }
  };
}
