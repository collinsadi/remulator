// The command line for scoring many nights at once, without their signals: one line of JSON for
// each night, with the figures of its sleep report. The validation reads these.
//
//   node packages/engine/src/cli/cohort.ts --ages 25,45,70 --nights 200 [--first 1]
//
// Night k of an age has seed `first + k`; odd seeds are women and even seeds men.

import { parseArgs } from 'node:util';
import { averageSleeper } from '../model/sleeper.ts';
import { HEARD } from '../score/drivers.ts';
import { buildScore } from '../score/score.ts';
import { summarize } from '../score/summary.ts';
import type { NightConfig } from '../types.ts';

const { values } = parseArgs({
  options: {
    ages: { type: 'string', default: '25,45,70' },
    nights: { type: 'string', default: '200' },
    first: { type: 'string', default: '1' }
  }
});
const ages = values.ages.split(',').map(Number);
const nights = Number(values.nights);
const first = Number(values.first);
if (ages.some((age) => !(age >= 18 && age <= 85)) || !Number.isInteger(nights) || nights < 1 || !Number.isInteger(first) || first < 0) {
  console.error('Usage: node packages/engine/src/cli/cohort.ts --ages 25,45,70 --nights 200 [--first 1]');
  process.exit(2);
}

for (const age of ages) {
  for (let k = 0; k < nights; k += 1) {
    const seed = first + k;
    const sex = seed % 2 === 1 ? 'female' : 'male';
    const config: NightConfig = {
      seed,
      sleeper: averageSleeper(age, sex, seed),
      night: {
        bedtime: '23:00',
        alarm: '07:00',
        sleepDebtHours: 0,
        startingPosition: 'back',
        room: { noiseDb: 30, lightLux: 0, temperatureC: 19, mainsHz: 50 }
      },
      conditions: [],
      substances: [],
      events: []
    };
    const began = performance.now();
    const score = buildScore(config);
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

    console.log(
      JSON.stringify({
        seed,
        age,
        sex,
        milliseconds,
        summary: summarize(score),
        firstRemSkipped:
          run.remPeriods.count > 0 && run.nremEpisodes.count > 1 && run.remPeriods.columns.start[0]! > run.nremEpisodes.columns.start[1]!,
        sleepHours: sleepSeconds / 3600,
        spindlesPerMinuteN2: inStage(score.spindles.columns.start, score.spindles.count, 2) / (stageSeconds(2) / 60 || 1),
        slowWavesPerMinuteN3: inStage(score.slowWaves.columns.start, score.slowWaves.count, 3) / (stageSeconds(3) / 60 || 1),
        kComplexesPerMinuteN2: kComplexes / (stageSeconds(2) / 60 || 1),
        eyeMovementsPerMinuteRem: inStage(score.eyes.columns.start, score.eyes.count, 4) / (stageSeconds(4) / 60 || 1),
        heartbeats: score.heartbeats.count,
        breaths: score.breaths.count,
        soundsHeard: heard
      })
    );
  }
}
