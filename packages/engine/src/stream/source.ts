// What a stream is made from where the engine is at hand, as on the command line: a night,
// recorded through one lens, to which each cue is played as a sound in the room. The page has its
// own, with the engine in its Worker; both read what came of a cue the same way.

import { HEARD } from '../score/drivers.ts';
import type { EngineNight } from '../night.ts';
import type { Lens, Night } from '../types.ts';
import type { CueOutcome } from './protocol.ts';
import type { StreamSource } from './streamer.ts';

/** What came of a sound, by the number the night keeps for it. */
const OUTCOMES: Readonly<Record<number, CueOutcome>> = {
  [HEARD.nothing]: 'nothing',
  [HEARD.kComplex]: 'k-complex',
  [HEARD.arousal]: 'arousal',
  [HEARD.awakening]: 'awakening',
  [HEARD.awake]: 'awake'
};

/** How long after a sound its effect can begin, in seconds: a little more than the second it is heard in. */
const HEARD_WITHIN = 2;

/** What came of the sound made at a second of the night. Null if the night holds no sound made then. */
export function outcomeAt(night: Pick<Night, 'events'>, at: number): CueOutcome | null {
  const found = night
    .events({ from: at, to: at + HEARD_WITHIN }, ['cue'])
    .find((event) => Math.abs((event.values.at ?? Number.NaN) - at) < 1e-6);
  return found ? (OUTCOMES[found.values.outcome ?? -1] ?? null) : null;
}

/** A night at hand as a stream's source. Each cue makes the night a branch of itself, from the cue on. */
export function nightSource(night: EngineNight, lens: Lens): StreamSource & { readonly night: EngineNight } {
  let now = night;
  return {
    signals(range) {
      // The device's other sensors too: a stream sends what the device sends.
      const made = now.signals(lens, range);
      const others = now.sensorsFor(lens)?.window(range).streams ?? [];
      return Promise.resolve(others.length > 0 ? { t0: made.t0, streams: [...made.streams, ...others] } : made);
    },
    play(at, loudnessDb) {
      now = now.branch({ kind: 'sound', at, loudnessDb });
      const outcome = outcomeAt(now, at);
      return outcome ? Promise.resolve(outcome) : Promise.reject(new Error(`The night holds no sound at ${at} s.`));
    },
    get night() {
      return now;
    }
  };
}
