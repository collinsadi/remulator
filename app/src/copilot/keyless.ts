// The Copilot without a key. What is typed is found among what the page does (`commands.ts`) and done
// at once, as a hand would do it, or proposed where it would change the night or begin it: the same
// cards as the Copilot's with a key, and the same yes. Each is answered in a line of the simulator's
// own, saying what was done and where it is done by hand. What is in view and the dream last told are
// the simulator's own words too. Nothing is sent anywhere, and nothing is counted.

import { UNTURNED } from '../stage/framing.ts';
import { byHand, commandFor, infoOf, notOffered, type Player } from './commands.ts';
import { cameraTitle, createPlans, isPlan, planEntry, type Hands } from './plans.ts';
import { accepted, type Change } from './proposals.ts';
import type { Copilot, CopilotOptions, CopilotState, Entry } from './session.ts';
import { proposed } from './tools/act.ts';

export interface KeylessOptions extends Pick<CopilotOptions, 'world' | 'builtIn' | 'apply' | 'hands'> {
  /** How the night plays, where one is on show to be played. */
  player(): Player | null;
}

export function createKeyless(options: KeylessOptions): Copilot {
  const { world } = options;
  const listeners = new Set<() => void>();
  let entries: Entry[] = [];
  let busy = false;
  let next = 1;
  let running: AbortController | null = null;
  let snapshot: CopilotState = { entries, busy, spent: 0, cap: 0 };
  const emit = (): void => {
    snapshot = { entries, busy, spent: 0, cap: 0 };
    for (const listener of listeners) listener();
  };
  const update = (id: number, change: (entry: Entry) => Entry): void => {
    entries = entries.map((entry) => (entry.id === id ? change(entry) : entry));
    emit();
  };
  const hands = (): Hands => ({ ...options.hands, world, apply: (setup) => options.apply({ kind: 'go', setup }) });
  const plans = createPlans(hands, (id, change) => update(id, (entry) => (entry.kind === 'plan' ? { ...entry, ...change(entry) } : entry)));
  const waiting = (): boolean => entries.some((entry) => (entry.kind === 'proposal' || entry.kind === 'plan') && entry.state === 'waiting');

  /** A line of the simulator's own: what was done, or why not; or what is in view, or the dream, in its words in full. */
  const line = (text: string, inFull = false): Entry => ({
    kind: 'answer',
    id: next++,
    text: inFull ? '' : text,
    state: 'done',
    note: null,
    builtIn: inFull ? text : null,
    story: false,
    tokens: 0,
    usd: null,
    sent: null
  });

  /** What the visitor's words come to: a line, or a proposal that waits for their yes. */
  function answer(typed: string): Entry {
    const command = commandFor(typed, {
      phase: world.phase(),
      room: world.camera().room,
      offers: (id) => world.offers(id),
      player: options.player()
    });
    switch (command.kind) {
      case 'say':
        return line(command.said);
      case 'built-in':
        return line(options.builtIn(command.job), true);
      case 'camera':
        return line(world.frame(command.view, UNTURNED) ?? `Done: ${cameraTitle(command.view)}. ${byHand(infoOf('look'))}`);
      case 'speed':
        return line(world.setSpeed(command.speed) ?? `Done: the night plays at ${command.speed}×. ${byHand(infoOf('speed'))}`);
      case 'play': {
        const play = infoOf('play');
        if (!world.offers('play') || !world.act('play')) return line(notOffered(play));
        return line(`Done: the night ${command.on ? 'plays' : 'is paused'}. ${byHand(play)}`);
      }
      case 'act': {
        const info = infoOf(command.id);
        return line(world.act(command.id) ? `Done: ${info.title}. ${byHand(info)}` : notOffered(info));
      }
      case 'propose': {
        const info = infoOf(command.id);
        const outcome = proposed(world, command.id);
        if (outcome.kind !== 'proposal')
          return line(world.offers(command.id) ? `${info.title} cannot be done at this moment.` : notOffered(info));
        const { change } = outcome;
        return isPlan(change) ? planEntry(next++, change) : { kind: 'proposal', id: next++, change: change as Change, state: 'waiting' };
      }
    }
  }

  return {
    state: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async ask(words, job) {
      const typed = words.trim();
      if (!typed || busy || waiting()) return;
      entries = [...entries, { kind: 'asked', id: next++, words: typed, job }];
      entries = [...entries, job === 'ask' ? answer(typed) : line(options.builtIn(job), true)];
      emit();
    },
    stop() {
      running?.abort();
    },
    async decide(id, yes) {
      const entry = entries.find((one) => one.id === id);
      if (!entry || (entry.kind !== 'proposal' && entry.kind !== 'plan') || entry.state !== 'waiting') return;
      if (entry.kind === 'proposal') {
        let outcome: 'accepted' | 'declined' | 'stale' = yes ? 'accepted' : 'declined';
        if (yes) {
          const made = accepted(entry.change, world.setup());
          if (made.kind === 'stale') outcome = 'stale';
          else options.apply(made);
        }
        update(id, (one) => (one.kind === 'proposal' ? { ...one, state: outcome } : one));
        return;
      }
      if (!yes) {
        update(id, (one) => (one.kind === 'plan' ? { ...one, state: 'declined' } : one));
        return;
      }
      // Stop stops it between steps.
      busy = true;
      running = new AbortController();
      try {
        await plans.carryOut(entry, running.signal);
      } finally {
        running = null;
        busy = false;
        emit();
      }
    },
    undo(id, index) {
      const entry = entries.find((one) => one.id === id);
      if (entry?.kind === 'plan') plans.undo(entry, index);
    },
    setCap() {}
  };
}
