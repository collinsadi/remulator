// A stretch of the night, as the engine knows it and as a device records it: the stage of each
// page and what happened on it, how the sleeper lay, and how well each electrode touched the skin.
// Up to five minutes in detail; longer, up to two hours, a page at a time in short.

import { deviceById, type ContactState, type Device, type ElectrodeContact } from '@remulator/engine';
import { lensOf } from '../../session/setup.ts';
import { clockText } from '../../traces/layout.ts';
import type { ToolHandler } from '../loop.ts';
import { sightOf, type Sight, type World } from '../tutor.ts';
import { EPOCH, NO_NIGHT, SEARCHABLE, closed, isRecord, refuse, result, stretch, tenths } from './shape.ts';

/** How long a stretch may be in detail, and at all. */
export const DETAIL_S = 300;
export const LONGEST_S = 7200;
const LISTED = 30;
const WORST: readonly ContactState[] = ['off', 'poor', 'fair', 'good'];

/** How well a channel's electrodes touch the skin: the worse of the two it listens between. */
function contactOf(device: Device, contact: readonly ElectrodeContact[]): { label: string; contact: ContactState }[] {
  const state = new Map(contact.map((one) => [one.place, one.state]));
  return device.channels
    .filter((channel) => channel.kind === 'head' && channel.plus)
    .map((channel) => {
      const states = [channel.plus, channel.minus].flatMap((place) => (place && state.has(place) ? [state.get(place)!] : []));
      const worst = WORST.find((one) => states.includes(one)) ?? 'good';
      return { label: channel.label, contact: worst };
    });
}

export function windowTool(world: World): ToolHandler {
  return {
    reads: true,
    spec: {
      name: 'get_window',
      description: `A stretch of the night: the stage of each page, the events on it, how the sleeper lay, and how well each electrode of the device touched the skin, for the device as worn, the sleep laboratory, or both. Up to ${DETAIL_S} seconds in detail; longer, up to ${LONGEST_S} seconds, a page at a time in short. It gives no waveforms. A page the visitor has yet to score shows as hidden, with nothing of what happened on it.`,
      input: closed({
        from_s: { type: 'number', description: 'From this many seconds after lights out: 0 or more.' },
        to_s: {
          type: 'number',
          description: `To this many seconds after lights out: more than from_s, at most ${LONGEST_S} seconds later, and no more than the night’s length.`
        },
        lens: { type: 'string', enum: ['fitted', 'lab', 'both'], description: 'The device as worn, the sleep laboratory, or both.' }
      })
    },
    run(input) {
      const sight = sightOf(world);
      if (!sight) return NO_NIGHT;
      const span = stretch(input, sight.view.duration, LONGEST_S);
      if (typeof span === 'string') return refuse(span);
      const lens = isRecord(input) ? input.lens : undefined;
      if (lens !== 'fitted' && lens !== 'lab' && lens !== 'both') return refuse('lens must be fitted, lab or both.');
      const { from, to } = span;
      const first = Math.floor(from / EPOCH);
      const last = Math.min(Math.ceil(to / EPOCH), sight.view.timeline().stages.length) - 1;
      const pages = Array.from({ length: last - first + 1 }, (_, k) => first + k);
      const events = sight.events({ from, to }, SEARCHABLE).filter((event) => event.start >= from);
      if (to - from > DETAIL_S) return result(inShort(sight, pages, events));

      const middle = (from + to) / 2;
      const setup = world.setup();
      const ids = lens === 'both' ? [...new Set([setup.deviceId, 'psg'])] : [lens === 'lab' ? 'psg' : setup.deviceId];
      const shown = sight.stage(Math.floor(middle / EPOCH)) !== 'hidden';
      const body = shown ? sight.view.body(middle) : null;
      return result({
        from: clockText(world.lightsOut(), from),
        to: clockText(world.lightsOut(), to),
        pages: pages.map((epoch) => ({ page: epoch + 1, at: clockText(world.lightsOut(), epoch * EPOCH), stage: sight.stage(epoch) })),
        events: {
          count: events.length,
          listed: Math.min(LISTED, events.length),
          list: events
            .slice(0, LISTED)
            .map((event) => ({ id: event.id, kind: event.kind, at_s: tenths(event.start), length_s: tenths(event.duration) }))
        },
        // How the sleeper lies says nothing of the stage; whether the eyes are open would, so a hidden page gives neither.
        sleeper: body ? { lying: body.position, eyes: body.eyesOpen > 0.5 ? 'open' : 'closed', mask: body.mask } : 'hidden',
        devices: ids.map((id) => {
          const device = deviceById(id);
          return { name: device.name, channels: contactOf(device, sight.view.contact(lensOf(setup, id), middle)) };
        })
      });
    }
  };
}

/** A long stretch, a page at a time: its stage, and how many events began on it. */
function inShort(sight: Sight, pages: readonly number[], events: readonly { kind: string; start: number }[]): Record<string, unknown> {
  const on = new Map<number, number>();
  for (const event of events) on.set(Math.floor(event.start / EPOCH), (on.get(Math.floor(event.start / EPOCH)) ?? 0) + 1);
  const kinds = new Map<string, number>();
  for (const event of events) kinds.set(event.kind, (kinds.get(event.kind) ?? 0) + 1);
  return {
    pages: pages.length,
    first_page: pages[0]! + 1,
    stages: pages.map((epoch) => sight.stage(epoch)).join(','),
    events_per_page: pages.map((epoch) => (sight.stage(epoch) === 'hidden' ? '-' : String(on.get(epoch) ?? 0))).join(','),
    events: { count: kinds.size, kinds: [...kinds].map(([kind, count]) => ({ kind, count })) },
    detail: `Ask for at most ${DETAIL_S} seconds to see the events, the sleeper and the electrodes.`
  };
}
