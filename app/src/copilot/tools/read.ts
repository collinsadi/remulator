// The tools that only read the night, or move where it is looked at: the night in numbers, a
// search of its events, a jump to a moment, the speed of play, and what was decided of a dream.
//
// Each answer writes its numbers as the interface writes them, with the unit in the field's name,
// so the check on numbers compares like with like, and gives a count with every list. Each reads
// the night through what the Copilot may see of it, so a page the visitor has yet to score, and a
// mystery sleeper's condition, are never in an answer.

import { castMember, deviceById, sizeFor, type EventKind } from '@remulator/engine';
import { figuresOf } from '../../explain/figures.ts';
import { SPEEDS } from '../../session/clock.ts';
import { CONDITION_WORDS, SUBSTANCE_WORDS, severityWord } from '../../sheets/given.ts';
import { clockText } from '../../traces/layout.ts';
import type { ToolHandler } from '../loop.ts';
import { sightOf, type World } from '../tutor.ts';
import { deviceFacts } from './device.ts';
import { EPOCH, NO_NIGHT, SEARCHABLE, STAGES, closed, isRecord, refuse, result, second, stretch, tenths } from './shape.ts';

export function readTools(world: World): ToolHandler[] {
  const overview: ToolHandler = {
    reads: true,
    spec: {
      name: 'get_overview',
      description:
        'The night that is open, in numbers: how long it is, lights out, the minutes of each stage, the figures of a sleep report, how many there are of each kind of event, what the sleeper has and took, and the device: what it records, what it cannot tell, and how it is worn.',
      input: closed({})
    },
    run() {
      const sight = sightOf(world);
      if (!sight) return NO_NIGHT;
      const { view, score } = sight;
      const setup = world.setup();
      const stages = view.timeline().stages;
      const counts = SEARCHABLE.map((kind) => ({ kind, count: sight.events({ from: 0, to: view.duration }, [kind]).length })).filter(
        (one) => one.count > 0
      );
      const nameOf = (id: string, words: readonly { id: string; name: string }[]): string => words.find((one) => one.id === id)?.name ?? id;
      return result({
        sleeper: castMember(setup.sleeperId).name,
        lights_out: world.lightsOut(),
        length_s: view.duration,
        epochs: stages.length,
        // While pages are hidden, their stages and what is made from every page are not given.
        ...(sight.partial
          ? { stages: 'hidden while the visitor scores', events_counted: 'on scored pages only' }
          : {
              stage_min: STAGES.map((stage) => {
                const epochs = stages.filter((one) => one === stage).length;
                return { stage, min: (epochs * EPOCH) / 60, share_pct: Math.round((epochs / stages.length) * 100) };
              }),
              figures: figuresOf(score).map((figure) => ({ name: figure.name, shown: figure.shown }))
            }),
        events: { count: counts.length, kinds: counts },
        ...(sight.mystery
          ? { conditions: 'a mystery sleeper: what the matter is goes unsaid until the visitor names it', taken: 'unsaid' }
          : {
              conditions: setup.conditions.map((one) => ({ name: nameOf(one.id, CONDITION_WORDS), severity: severityWord(one.severity) })),
              taken: setup.substances.map((one) => {
                const words = SUBSTANCE_WORDS.find((word) => word.id === one.id);
                return {
                  name: words?.name ?? one.id,
                  amount: `${one.dose} ${words ? words.unit[one.dose === 1 ? 0 : 1] : ''}`.trim(),
                  at: one.takenAt
                };
              })
            }),
        device: deviceFacts(deviceById(setup.deviceId), setup.fit, sizeFor(setup.profile.headCircumferenceCm))
      });
    }
  };

  const find: ToolHandler = {
    reads: true,
    spec: {
      name: 'find_events',
      description:
        'Finds events of the night by kind, stage and time, and by how they stand to events of another kind: after one ends, before one starts, or during one. Times are seconds from lights out. Events on a page the visitor has yet to score are not found.',
      input: closed({
        kinds: { type: 'array', items: { type: 'string', enum: SEARCHABLE }, description: 'The kinds of event to find: one or more.' },
        stage: { type: 'string', enum: [...STAGES, 'any'], description: 'Only events that begin on a page of this stage, or any.' },
        from_s: { type: 'number', description: 'From this many seconds after lights out: 0 or more.' },
        to_s: {
          type: 'number',
          description: 'To this many seconds after lights out: more than from_s, and no more than the night’s length.'
        },
        relation: {
          type: 'string',
          enum: ['none', 'after', 'before', 'during'],
          description: 'How the events stand to events of other_kind.'
        },
        other_kind: { type: 'string', enum: [...SEARCHABLE, 'none'], description: 'The other kind, or none when relation is none.' },
        within_s: { type: 'number', description: 'For after and before: how many seconds apart at most, from 0 to 600.' },
        limit: { type: 'integer', description: 'How many to list, from 1 to 50. The count is of all that were found.' }
      })
    },
    run(input) {
      const sight = sightOf(world);
      if (!sight) return NO_NIGHT;
      const { view } = sight;
      if (!isRecord(input)) return refuse('The input must be an object with the fields the tool lists.');
      const kinds = input.kinds;
      if (!Array.isArray(kinds) || kinds.length === 0 || !kinds.every((kind) => (SEARCHABLE as readonly unknown[]).includes(kind)))
        return refuse(`kinds must list one or more of: ${SEARCHABLE.join(', ')}.`);
      const span = stretch(input, view.duration, view.duration);
      if (typeof span === 'string') return refuse(span);
      const { from, to } = span;
      const stage = input.stage;
      if (typeof stage !== 'string' || ![...STAGES, 'any'].includes(stage)) return refuse('stage must be one of W, N1, N2, N3, R or any.');
      const relation = input.relation;
      if (relation !== 'none' && relation !== 'after' && relation !== 'before' && relation !== 'during')
        return refuse('relation must be none, after, before or during.');
      const other = input.other_kind;
      if (relation !== 'none' && !(SEARCHABLE as readonly unknown[]).includes(other))
        return refuse('other_kind must name a kind of event when relation is not none.');
      const within = input.within_s;
      if (typeof within !== 'number' || !(within >= 0 && within <= 600)) return refuse('within_s must be from 0 to 600 seconds.');
      const limit = input.limit;
      if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 50)
        return refuse('limit must be a whole number from 1 to 50.');

      let found = sight.events({ from, to }, kinds as EventKind[]).filter((event) => event.start >= from);
      if (stage !== 'any') found = found.filter((event) => sight.stage(Math.floor(event.start / EPOCH)) === stage);
      if (relation !== 'none') {
        const others = sight.events({ from: Math.max(0, from - 600), to: Math.min(view.duration, to + 600) }, [other as EventKind]);
        found = found.filter((event) =>
          others.some((one) => {
            const end = one.start + one.duration;
            if (relation === 'after') return event.start >= end && event.start - end <= within;
            if (relation === 'before')
              return event.start + event.duration <= one.start && one.start - (event.start + event.duration) <= within;
            return event.start < end && event.start + event.duration > one.start;
          })
        );
      }
      return result({
        count: found.length,
        listed: Math.min(limit, found.length),
        events: found.slice(0, limit).map((event) => ({
          id: event.id,
          kind: event.kind,
          at: clockText(world.lightsOut(), event.start),
          at_s: tenths(event.start),
          length_s: tenths(event.duration),
          stage: sight.stage(Math.floor(event.start / EPOCH))
        }))
      });
    }
  };

  const jump: ToolHandler = {
    reads: true,
    spec: {
      name: 'jump_to',
      description: 'Moves where the night is looked at to a moment of it: the traces, the sleeper and the brain all go there.',
      input: closed({ t_s: { type: 'number', description: 'Seconds after lights out: from 0 to the night’s length.' } })
    },
    run(input) {
      const sight = sightOf(world);
      if (!sight) return NO_NIGHT;
      if (!isRecord(input)) return refuse('The input must be an object with the field t_s.');
      const at = second(input, 't_s', sight.view.duration);
      if (typeof at === 'string') return refuse(at);
      const held = world.seek(at);
      if (typeof held === 'string') return refuse(held);
      const epoch = Math.min(Math.floor(at / EPOCH), sight.view.timeline().stages.length - 1);
      return result({ at: clockText(world.lightsOut(), at), at_s: at, epoch: epoch + 1, stage: sight.stage(epoch) });
    }
  };

  const speed: ToolHandler = {
    reads: true,
    spec: {
      name: 'set_speed',
      description: 'Sets how fast the night plays: seconds of the night for each second of watching.',
      input: closed({ speed: { type: 'integer', enum: [...SPEEDS], description: 'One of the speeds the player offers.' } })
    },
    run(input) {
      if (!isRecord(input) || !(SPEEDS as readonly unknown[]).includes(input.speed))
        return refuse(`speed must be one of ${SPEEDS.join(', ')}.`);
      const held = world.setSpeed(input.speed as number);
      if (typeof held === 'string') return refuse(held);
      return result({ speed: input.speed });
    }
  };

  const dream: ToolHandler = {
    reads: true,
    spec: {
      name: 'dream_report_facts',
      description:
        'What the engine decided of one time the sleeper was woken and asked: whether there was a dream to tell, how long it is told as, how vivid it was, whether it was lived through as a story, whether it was lucid, and whether a cue was taken into it. The words of a report are for the Copilot to write, as an invented story.',
      input: closed({
        awakening: { type: 'integer', description: 'Which time they were woken, counted from 1 in the order of the night.' }
      })
    },
    run(input) {
      const sight = sightOf(world);
      if (!sight) return NO_NIGHT;
      const reports = sight.view.reports();
      if (reports.length === 0) return refuse('The sleeper has not been woken and asked on this night: there is no report.');
      const which = isRecord(input) ? input.awakening : undefined;
      if (typeof which !== 'number' || !Number.isInteger(which) || which < 1 || which > reports.length)
        return refuse(`awakening must be a whole number from 1 to ${reports.length}.`);
      const report = reports[which - 1]!;
      const vivid = report.vivid === null ? null : report.vivid < 1 / 3 ? 'faint' : report.vivid < 2 / 3 ? 'clear' : 'vivid';
      return result({
        count: reports.length,
        awakening: which,
        at: clockText(world.lightsOut(), report.at),
        // The stage they were woken from is that of the page before they woke, and is hidden with it.
        woken_from: sight.stage(Math.max(0, Math.floor((report.at - 1) / EPOCH))) === 'hidden' ? 'hidden' : report.stage,
        experience: report.experience,
        told_as: report.length,
        vivid,
        lived_through: report.story,
        lucid: report.lucid,
        cue_taken_in: report.cue
      });
    }
  };

  return [overview, find, jump, speed, dream];
}
