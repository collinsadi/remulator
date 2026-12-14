import { describe, expect, it } from 'vitest';
import { createNight } from '@remulator/engine';
import { createBudget } from '../src/copilot/budget.ts';
import {
  NAMES,
  SENT_LINE,
  allowedBy,
  disclosed,
  inViewText,
  placeText,
  recorded,
  settingsText,
  systemParts,
  turnText
} from '../src/copilot/context.ts';
import { INSTRUCTIONS } from '../src/copilot/instructions.ts';
import { createConversation, type LoopEvent } from '../src/copilot/loop.ts';
import { numbersIn, strangers } from '../src/copilot/numbers.ts';
import { modelById } from '../src/copilot/models.ts';
import { PACK_NAME, referencePack } from '../src/copilot/pack.ts';
import { readTools } from '../src/copilot/tools/read.ts';
import { sightOf, type World } from '../src/copilot/tutor.ts';
import { configOf, firstSetup, withCondition, withDevice, withSubstance } from '../src/session/setup.ts';
import { call, end, say, scripted, used } from './scripted-provider.ts';

const setup = withSubstance(withCondition(firstSetup(), 'insomnia', 1 / 3), 'alcohol', 2, '22:00');
const night = createNight(configOf(setup));
let hidden = new Set<number>();
const world: World = {
  night: () => ({ view: night, score: night.score }),
  setup: () => setup,
  lightsOut: () => setup.night.bedtime,
  playhead: () => 3600,
  seek: () => undefined,
  setSpeed: () => undefined,
  act: () => false,
  offers: () => false,
  phase: () => 'night',
  camera: () => ({ room: 'bedroom', view: 'bed' }),
  frame: () => undefined,
  hidden: () => hidden,
  mystery: () => false,
  graded: () => null,
  past: () => [],
  signals: () => Promise.reject(new Error('not asked for'))
};

async function all(events: AsyncGenerator<LoopEvent>): Promise<LoopEvent[]> {
  const seen: LoopEvent[] = [];
  for await (const event of events) seen.push(event);
  return seen;
}

describe('what is sent', () => {
  it('starts with the instructions and the reference, the same for every call, and only the reference marked for the cache', () => {
    const [instructions, pack] = systemParts();
    expect(instructions).toEqual({ text: INSTRUCTIONS });
    expect(pack).toEqual({ text: referencePack(), cached: true });
    expect(systemParts()).toEqual([instructions, pack]);
  });

  it('gives the settings a line each, what the sleeper has and took where there is some, and none of it for a mystery', () => {
    const text = settingsText(setup, false);
    expect(text).toContain(`sleeper.age (Age): ${setup.profile.age}`);
    expect(text).toContain('condition.insomnia (Insomnia): mild');
    expect(text).toContain('taken.alcohol (Alcohol): 2');
    expect(text).not.toContain('condition.narcolepsy');
    const hiddenText = settingsText(setup, true);
    expect(hiddenText).not.toMatch(/insomnia|alcohol/i);
    expect(hiddenText).toMatch(/mystery sleeper/);
    expect(settingsText(withDevice(firstSetup(), 'psg'), false)).not.toContain('band.tension');
  });

  it('gives the facts in view: the visitor’s level, the device, the page at the playhead, and a selection', () => {
    const sight = sightOf(world)!;
    const text = inViewText(sight, {
      playhead: 3600,
      selection: { from: 3600, to: 3690 },
      lightsOut: '23:00',
      level: 'beginner',
      device: 'psg'
    });
    expect(text).toContain('the visitor’s level: beginner');
    expect(text).toContain('the device: Sleep laboratory');
    expect(text).toContain('the page at the playhead: from 00:00:00 to 00:00:30, pages 121 to 121; stages: ');
    expect(text).toContain('the stretch the visitor selected: from 00:00:00 to 00:01:30, pages 121 to 123');
    hidden = new Set([120]);
    expect(inViewText(sightOf(world)!, { playhead: 3600, selection: null, lightsOut: '23:00', level: 'expert', device: 'psg' })).toMatch(
      /stages: hidden; events that began in it: none/
    );
    hidden = new Set();
  });

  it('puts what the visitor said first, then the settings and the facts, each in its own part', () => {
    expect(turnText({ words: 'Why so many arousals?', settings: 'a: 1', inView: 'b: 2' })).toBe(
      'Why so many arousals?\n\n<settings>\na: 1\n</settings>\n\n<in_view>\nb: 2\n</in_view>'
    );
    expect(SENT_LINE('Anthropic')).toBe(
      'Sent to Anthropic: your words, the current settings, where you are in the app, and the facts for the stretch in view.'
    );
  });

  it('says where the visitor is: the room and its step, what the camera looks at, the sheet open, and a lesson or scoring', () => {
    expect(
      placeText({ room: 'fitting room', step: 'choosing who sleeps', view: 'seated', sheet: null, lesson: null, scoring: false })
    ).toBe('where the visitor is: in the fitting room, choosing who sleeps, the camera looking at the head and shoulders, no sheet open');
    expect(
      placeText({
        room: 'fitting room',
        step: 'at the checks, with the night waiting where it was left',
        view: 'eyes',
        sheet: 'Band',
        lesson: null,
        scoring: false
      })
    ).toBe(
      'where the visitor is: in the fitting room, at the checks, with the night waiting where it was left, the camera looking at the eyes, the Band sheet open'
    );
    expect(
      placeText({ room: 'bedroom', step: null, view: 'shoulder', sheet: 'Side by side', lesson: 'The first spindle', scoring: true })
    ).toBe(
      'where the visitor is: in the bedroom, the camera looking over the shoulder, the Side by side sheet open, taking the lesson “The first spindle”, scoring a stretch of the night by hand'
    );
  });

  it('allows the numbers of the instructions and the reference, of what was said and shown, and of the tools’ results, and no other', () => {
    const allowed = allowedBy([
      { role: 'user', text: 'A 52-year-old man.' },
      { role: 'assistant', text: '', calls: [{ id: 'a', name: 'find_events', input: {} }] },
      { role: 'tool', results: [{ id: 'a', content: JSON.stringify({ count: 17, events: [] }) }] }
    ]);
    expect(strangers('He is 52, with 17 of them and slow waves over 75 µV.', allowed, NAMES)).toEqual([]);
    expect(strangers('He had 4321 of them.', allowed, NAMES)).toEqual(['4321']);
    // The instructions are sent too: what they say may be said back.
    expect(strangers(numbersIn(INSTRUCTIONS, NAMES).numbers.join(', '), allowedBy([]), NAMES)).toEqual([]);
    // A channel or a device is a name, not a number.
    expect(NAMES).toEqual(expect.arrayContaining(['F4-M1', 'AF7', 'TP10', 'Forehead band, 4 channels']));
    expect(strangers('Compare F4-M1 with AF7 on the Forehead band, 4 channels.', allowed, NAMES)).toEqual([]);
  });
});

describe('a request, as it leaves and as it is shown', () => {
  it('holds only the allowed parts, and "See what was sent" is drawn from it', async () => {
    const provider = recorded(
      scripted([
        [call('c1', 'get_overview', {}), used({ input: 10, output: 5 }), end('tool_calls')],
        [say('The night is long.'), used({ input: 10, output: 5 }), end()]
      ])
    );
    const talk = createConversation({
      provider,
      model: modelById('claude-haiku-5-5'),
      modelName: 'claude-haiku-5-5',
      system: systemParts(),
      tools: readTools(world),
      budget: createBudget(1),
      maxOutputTokens: 1000
    });
    const words = turnText({
      words: 'How long is the night?',
      settings: settingsText(setup, false),
      inView: 'the visitor’s level: beginner'
    });
    await all(talk.ask(words, new AbortController().signal));
    const request = provider.last()!;
    expect(Object.keys(request).sort()).toEqual(['effort', 'maxOutputTokens', 'messages', 'model', 'signal', 'system', 'tools']);
    expect(request.messages.map((message) => message.role)).toEqual(['user', 'assistant', 'tool']);
    expect(request.messages[0]).toEqual({ role: 'user', text: words });
    const shown = disclosed('Anthropic', request);
    expect(shown).toEqual({
      provider: 'Anthropic',
      model: 'claude-haiku-5-5',
      instructions: INSTRUCTIONS,
      pack: { name: PACK_NAME, characters: referencePack().length },
      tools: ['dream_report_facts', 'find_events', 'get_overview', 'jump_to', 'set_speed'],
      messages: request.messages
    });
    // Nothing that names or marks the visitor is sent.
    expect(JSON.stringify(request)).not.toMatch(/"(user_id|metadata|session|visitor_id)"/);
  });
});
