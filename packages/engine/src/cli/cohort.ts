// The command line for scoring many nights at once, without their signals: one line of JSON for
// each night, with the figures of its sleep report. The validation reads these.
//
//   node packages/engine/src/cli/cohort.ts --ages 25,45,70 --nights 200 [--first 1]
//   node packages/engine/src/cli/cohort.ts --ages 25 --nights 200 --sounds 45,55,65,75 [--every 12]
//   node packages/engine/src/cli/cohort.ts --ages 50 --nights 100 --conditions obstructive-apnea:0.67 [--cpap 0] [--bmi 30]
//   node packages/engine/src/cli/cohort.ts --ages 35 --nights 100 --substances caffeine:2@21:00
//   node packages/engine/src/cli/cohort.ts --ages 35 --nights 100 --room temperature=32 [--after 4]
//
// Night k of an age has seed `first + k`; odd seeds are women and even seeds men. Each line carries
// a checksum of its night as it was scored: two lines with the same one are the same night.
//
// With `--sounds`, a sound is made in each night every so many minutes, at each of the loudnesses
// in turn, as a laboratory that studies noise plays them: each begins with an epoch. The line then
// says of each sound how loud it was, how the epoch before it, its own and the next were scored,
// what it did, and whether an arousal began within a minute of it. Half way between two sounds
// the same is said of a moment at which nothing was played, to compare with.
//
// With `--conditions`, every sleeper has those conditions, each as severe as is said (0 to 1), and
// the line also gives the figures of the night's breathing. `--cpap` puts a mask with air under
// pressure on them from that second of the night, and `--bmi` gives them that build. With
// `--substances`, every sleeper took what is named, as much and when as is said. `--room` sets the
// room where it is not quiet, dark and cool. With `--after`, each line is the night after a night
// of that many hours in bed, with the sleep that night left owing.
//
// With `--asks`, the sleeper is asked every so many minutes, from the first half hour on, what is
// being lived, as a laboratory of dreams wakes its sleepers to ask, but without waking them: the
// night goes on as it was. The line then says of each moment how its epoch was scored, what was
// lived (0 nothing, 1 an experience that would not be recalled, 2 one that would), whether the
// sleeper was in truth awake, and the hour. `--recall` gives every sleeper that readiness to recall
// a dream, from 0 to 1. With `--wakes`, the sleeper is called awake every so many minutes and asked,
// as in a study of serial awakenings: the night changes with each call. The line then says of each
// call that woke the sleeper, or found them awake, how the epoch before it was scored, what was told
// (0 nothing, 1 a dream that could not be told, 2 one that could, 3 they had been awake), how long the
// dream was told as (0 short, 1 not long, 2 long; -1 for no dream), and whether it was told as lived
// through (1) or thought (0; -1 for no dream). With `--questions`, every sleeper dreams lucidly as
// readily as can be, and a question is put every so many seconds while a dream is lucid, as an
// experimenter who saw its signal would: the line then says of each what came of it (0 rightly, 1
// wrongly, 2 not clearly, 3 not at all).
//
// With `--loop up` or `--loop down`, a click is aimed at each slow oscillation of deep sleep, at its up state or at its
// trough, as in a study of closed-loop sound: the line counts the night's slow waves, spindles and clicks.

import { parseArgs } from 'node:util';
import { checksum } from '../core/checksum.ts';
import { averageSleeper } from '../model/sleeper.ts';
import { reportOf } from '../score/dreams.ts';
import { HEARD, inOrder } from '../score/drivers.ts';
import { buildScore, type Score } from '../score/score.ts';
import { summarize, summarizeBreathing, summarizeSigns } from '../score/summary.ts';
import type { EventTable } from '../score/table.ts';
import type { NightConfig, UserEvent } from '../types.ts';
import { nightAfter } from '../model/nights.ts';
import { clockAfter, readConditions, readLevels, readRoom, readSubstances } from './arguments.ts';

const { values } = parseArgs({
  options: {
    ages: { type: 'string', default: '25,45,70' },
    nights: { type: 'string', default: '200' },
    first: { type: 'string', default: '1' },
    sounds: { type: 'string', default: '' },
    every: { type: 'string', default: '12' },
    conditions: { type: 'string', default: '' },
    substances: { type: 'string', default: '' },
    levels: { type: 'string', default: '' },
    room: { type: 'string', default: '' },
    after: { type: 'string' },
    cpap: { type: 'string' },
    bmi: { type: 'string' },
    asks: { type: 'string' },
    recall: { type: 'string' },
    wakes: { type: 'string' },
    questions: { type: 'string' },
    loop: { type: 'string' }
  }
});
const conditions = readConditions(values.conditions);
const levels = readLevels(values.levels);
const taken = readSubstances(values.substances);
const room = readRoom(values.room);
const after = values.after === undefined ? undefined : Number(values.after);
const cpap = values.cpap === undefined ? undefined : Number(values.cpap);
const bmi = values.bmi === undefined ? undefined : Number(values.bmi);
const asks = values.asks === undefined ? undefined : Number(values.asks);
const recall = values.recall === undefined ? undefined : Number(values.recall);
const wakes = values.wakes === undefined ? undefined : Number(values.wakes);
const questions = values.questions === undefined ? undefined : Number(values.questions);
const closedLoop = values.loop as 'up' | 'down' | undefined;
const ages = values.ages.split(',').map(Number);
const nights = Number(values.nights);
const first = Number(values.first);
const loudnesses = values.sounds ? values.sounds.split(',').map(Number) : [];
const every = Number(values.every);
if (
  ages.some((age) => !(age >= 18 && age <= 85)) ||
  !Number.isInteger(nights) ||
  nights < 1 ||
  !Number.isInteger(first) ||
  first < 0 ||
  loudnesses.some((loudness) => !(loudness >= 0 && loudness <= 120)) ||
  !(every >= 1) ||
  (cpap !== undefined && !(cpap >= 0)) ||
  (after !== undefined && !(after >= 1 && after <= 12)) ||
  (bmi !== undefined && !(bmi >= 15 && bmi <= 60)) ||
  (asks !== undefined && !(asks >= 1)) ||
  (recall !== undefined && !(recall >= 0 && recall <= 1)) ||
  (wakes !== undefined && !(wakes >= 5)) ||
  (questions !== undefined && !(questions >= 10)) ||
  (closedLoop !== undefined && closedLoop !== 'up' && closedLoop !== 'down')
) {
  console.error(
    'Usage: node packages/engine/src/cli/cohort.ts --ages 25,45,70 --nights 200 [--first 1] [--sounds 45,55,65,75] [--every 12] [--conditions obstructive-apnea:0.67] [--levels orexin:0] [--cpap 0] [--bmi 30]'
  );
  process.exit(2);
}

/** A checksum of a night as it was scored: its stages, the course of its sleep second by second, and when each thing in it began. */
function sumOf(score: Score): string {
  const sum = checksum();
  const run = score.drivers;
  for (const course of [score.labels.stages, run.hidden, run.depth, run.pressure, run.clockDrive, run.aroused, run.position]) {
    sum.add(course);
  }
  const tables = [run.arousals, run.wakeBouts, run.moves, run.acts, run.apneas, score.eyes, score.heartbeats, score.breaths];
  for (const table of [...tables, score.spindles, score.slowWaves] as EventTable[]) {
    sum.add(new Uint32Array([table.count]));
    sum.add(table.columns.start!.subarray(0, table.count));
  }
  return sum.digest();
}

/** Questions every so many seconds while a dream is lucid, from twenty seconds into it, each with a right answer from 1 to 4. */
function questionsOf(score: Score, seed: number): UserEvent[] {
  const out: UserEvent[] = [];
  const { lucidity } = score.dreams;
  for (let i = 0; i < lucidity.count; i += 1) {
    const [from, to] = [lucidity.columns.start[i]!, lucidity.columns.start[i]! + lucidity.columns.duration[i]!];
    for (let at = from + 20; at < to - 5; at += questions!) out.push({ kind: 'question', at, answer: 1 + ((seed + out.length) % 4) });
  }
  return out;
}

/** When the sleeper is called awake to be asked: every so many minutes from the first half hour on, each at the start of an epoch. */
function wakeTimes(seed: number, seconds: number): number[] {
  const times: number[] = [];
  if (wakes === undefined) return times;
  for (let at = 1800 + ((seed * 41) % 60) * wakes; at < seconds - 120; at += wakes * 60) times.push(30 * Math.round(at / 30) + 0.5);
  return times;
}

const TOLD = { none: 0, unrecalled: 1, recalled: 2, awake: 3 } as const;
const LENGTHS = { short: 0, medium: 1, long: 2 } as const;

/** What the sleeper told at each call that woke them or found them awake: see the head of this file. */
function toldOf(score: Score, seed: number): number[][] {
  const run = score.drivers;
  const made = new Set(wakeTimes(seed, 8 * 3600));
  const out: number[][] = [];
  for (let i = 0; i < run.sounds.count; i += 1) {
    const outcome = run.sounds.columns.outcome[i];
    if (!made.has(run.sounds.columns.at[i]!) || (outcome !== HEARD.awakening && outcome !== HEARD.awake)) continue;
    const told = reportOf(seed, run, score.dreams, run.sounds.columns.start[i]!);
    const before = Math.max(0, Math.floor(run.sounds.columns.at[i]! / 30) - 1);
    out.push([
      score.labels.stages[before]!,
      TOLD[told.experience],
      told.length === null ? -1 : LENGTHS[told.length],
      told.story === null ? -1 : told.story ? 1 : 0
    ]);
  }
  return out;
}

/** When the sleeper is asked what is lived: every so many minutes from the first half hour on, begun at another place in each night. */
function askTimes(seed: number, seconds: number): number[] {
  const times: number[] = [];
  if (asks === undefined) return times;
  for (let at = 1800 + ((seed * 53) % 60) * asks; at < seconds - 60; at += asks * 60) times.push(at);
  return times;
}

/** When the sounds of a night that is played to are made: one every so many minutes from the first half hour on, each at the start of an epoch, begun at another place in each night. */
function soundTimes(seed: number, seconds: number): number[] {
  const times: number[] = [];
  if (loudnesses.length === 0) return times;
  const begins = 1800 + ((seed * 37) % 100) * 0.01 * every * 60;
  for (let k = 0; begins + k * every * 60 < seconds - 120; k += 1) times.push(30 * Math.round((begins + k * every * 60) / 30) + 0.5);
  return times;
}

for (const age of ages) {
  for (let k = 0; k < nights; k += 1) {
    const seed = first + k;
    const sex = seed % 2 === 1 ? 'female' : 'male';
    const config: NightConfig = {
      seed,
      sleeper: {
        ...averageSleeper(age, sex, seed),
        ...(bmi === undefined ? {} : { bmi }),
        ...(recall === undefined ? {} : { dreamRecall: recall }),
        ...(questions === undefined ? {} : { lucidFrequency: 1 })
      },
      night: {
        bedtime: '23:00',
        alarm: '07:00',
        sleepDebtHours: 0,
        startingPosition: 'back',
        room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50, ...room }
      },
      conditions,
      substances: taken,
      ...(Object.keys(levels).length > 0 ? { levels } : {}),
      ...(closedLoop ? { protocol: { cues: [], awakenings: [], closedLoop } } : {}),
      events: [
        ...(cpap === undefined ? [] : [{ kind: 'cpap-on', at: cpap } satisfies UserEvent]),
        ...soundTimes(seed, 8 * 3600).map((at, k): UserEvent => ({
          kind: 'sound',
          at,
          loudnessDb: loudnesses[(k + seed) % loudnesses.length]!
        })),
        ...wakeTimes(seed, 8 * 3600).map((at): UserEvent => ({ kind: 'awakening', at }))
      ]
    };
    // The night after a night of so many hours in bed: that night is made first, for what it leaves owing. It is not
    // timed, and with no such night asked for none is made: the time is this night's own score.
    let owing: NightConfig | null = null;
    if (after !== undefined) {
      const before: NightConfig = { ...config, night: { ...config.night, alarm: clockAfter(config.night.bedtime, after) } };
      owing = nightAfter(before, buildScore(before));
    }
    const began = performance.now();
    const scored = buildScore(owing === null ? config : { ...owing, night: { ...owing.night, alarm: config.night.alarm } });
    // Questions are put while a dream is lucid: where that is, is read from the night first. A question changes nothing of the night.
    const score =
      questions === undefined
        ? scored
        : buildScore({ ...scored.config, events: inOrder([...scored.config.events, ...questionsOf(scored, seed)]) });
    const milliseconds = performance.now() - began;
    const run = score.drivers;

    // What the laws of the night are checked on, beside the report.
    let sleepSeconds = 0;
    for (let t = 0; t < run.seconds; t += 1) if (run.hidden[t] !== 0) sleepSeconds += 1;
    const stageSeconds = (stage: number): number => {
      let count = 0;
      for (const label of score.labels.stages) if (label === stage) count += 30;
      return count;
    };
    const inStage = (start: Float64Array, count: number, stage: number): number => {
      let found = 0;
      for (let i = 0; i < count; i += 1) if (score.labels.stages[Math.floor(start[i]! / 30)] === stage) found += 1;
      return found;
    };
    let kComplexes = 0;
    for (let i = 0; i < score.slowWaves.count; i += 1) if (score.slowWaves.columns.isolated[i]) kComplexes += 1;
    let heard = 0;
    for (let i = 0; i < run.sounds.count; i += 1) if (run.sounds.columns.outcome[i] !== HEARD.nothing) heard += 1;
    const stageOf = (epoch: number): number => score.labels.stages[Math.min(score.labels.stages.length - 1, Math.max(0, epoch))]!;
    const studied = (at: number, loudness: number, outcome: number): number[] => {
      const epoch = Math.floor(at / 30);
      let aroused = 0;
      for (let i = 0; i < run.arousals.count; i += 1) {
        const start = run.arousals.columns.start[i]!;
        if (start >= at && start < at + 60) aroused = 1;
      }
      return [loudness, stageOf(epoch - 1), stageOf(epoch), stageOf(epoch + 1), outcome, Math.floor(at / 3600), aroused];
    };

    console.log(
      JSON.stringify({
        seed,
        age,
        sex,
        milliseconds,
        checksum: sumOf(score),
        summary: summarize(score),
        firstRemSkipped:
          run.remPeriods.count > 0 && run.nremEpisodes.count > 1 && run.remPeriods.columns.start[0]! > run.nremEpisodes.columns.start[1]!,
        sleepHours: sleepSeconds / 3600,
        spindlesPerMinuteN2: inStage(score.spindles.columns.start, score.spindles.count, 2) / (stageSeconds(2) / 60 || 1),
        slowWavesPerMinuteN3: inStage(score.slowWaves.columns.start, score.slowWaves.count, 3) / (stageSeconds(3) / 60 || 1),
        kComplexesPerMinuteN2: kComplexes / (stageSeconds(2) / 60 || 1),
        eyeMovementsPerMinuteRem: inStage(score.eyes.columns.start, score.eyes.count, 4) / (stageSeconds(4) / 60 || 1),
        heartbeats: score.heartbeats.count,
        // The slow waves and spindles of the night, the hours of NREM sleep they came in, and the clicks aimed at slow oscillations.
        slowWaves: score.slowWaves.count,
        spindles: score.spindles.count,
        nremHours: run.hidden.reduce((sum, hidden) => sum + (hidden === 1 ? 1 : 0), 0) / 3600,
        clicks: score.clicks.length,
        breaths: score.breaths.count,
        soundsHeard: heard,
        // The night's breathing, where the sleepers were given something that troubles it.
        ...(conditions.length > 0 ||
        taken.length > 0 ||
        Object.keys(levels).length > 0 ||
        cpap !== undefined ||
        values.room ||
        after !== undefined
          ? { breathing: summarizeBreathing(score), signs: summarizeSigns(score), owedHours: score.config.night.sleepDebtHours }
          : {}),
        // Each sound that was made: how loud; how the epoch before it, its own and the next were scored (0 W, 1 N1,
        // 2 N2, 3 N3, 4 R); what it did (0 nothing, 1 a K-complex, 2 an arousal, 3 an awakening, 4 the sleeper was
        // awake); the hour of the night; and whether an arousal or an awakening began within a minute of it.
        sounds: Array.from({ length: run.sounds.count }, (_, i) =>
          studied(run.sounds.columns.at[i]!, run.sounds.columns.loudness[i]!, run.sounds.columns.outcome[i]!)
        ),
        // The same of moments half way between two sounds, at which nothing was played.
        quiet: soundTimes(seed, 8 * 3600).map((at) => studied(at + every * 30, 0, -1)),
        // What was lived at each moment the sleeper was asked: the scored stage of its epoch (0 W, 1 N1, 2 N2, 3 N3,
        // 4 R), what was lived (0 nothing, 1 an experience not recalled, 2 one recalled), 1 if the sleeper was in truth
        // awake, and the hour of the night.
        ...(wakes === undefined ? {} : { reports: toldOf(score, seed) }),
        ...(questions === undefined ? {} : { answers: score.dreams.answers.map((one) => one.outcome) }),
        ...(asks === undefined
          ? {}
          : {
              asks: askTimes(seed, run.seconds).map((at) => [
                stageOf(Math.floor(at / 30)),
                score.dreams.lived[at]!,
                run.hidden[at] === 0 ? 1 : 0,
                Math.round((at / 3600) * 1000) / 1000
              ])
            })
      })
    );
  }
}
