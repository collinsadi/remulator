// The command line for writing a night to a file: the recording as EDF+ or BDF+, and beside it
// the truth of the night as JSON.

import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { deviceById } from '../devices.ts';
import { recordNight } from '../export/recording.ts';
import { truthOf } from '../export/truth.ts';
import { averageSleeper } from '../model/sleeper.ts';
import { createNight } from '../night.ts';
import type { NightConfig } from '../types.ts';
import { readArguments, USAGE, UsageError } from './arguments.ts';

try {
  const read = readArguments(process.argv.slice(2));
  if (read === 'help') {
    console.log(USAGE);
  } else {
    const device = deviceById(read.device);
    const config: NightConfig = {
      seed: read.seed,
      sleeper: averageSleeper(read.age, read.sex, read.seed),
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
    const night = createNight(config);
    const truthPath = read.out.replace(/\.(edf|bdf)$/i, '.truth.json');
    writeFileSync(truthPath, `${JSON.stringify(truthOf(night))}\n`);

    if (read.signals) {
      const lens = { device: device.id, fit: { size: 'M', heightMm: 0, tiltDeg: 0, turnDeg: 0, tension: 0.5 }, room: config.night.room };
      const recording = recordNight(night, lens, { format: /\.bdf$/i.test(read.out) ? 'bdf' : 'edf', channels: read.channels });
      const file = openSync(read.out, 'w');
      try {
        writeSync(file, recording.header);
        for (let index = 0; index < recording.records; index += 1) writeSync(file, recording.record(index));
      } finally {
        closeSync(file);
      }
      const megabytes = (recording.bytes / 1048576).toFixed(1);
      console.log(`${read.out}: ${recording.channels.length} channels of ${device.name}, ${night.duration / 3600} hours, ${megabytes} MB.`);
    }
    console.log(`${truthPath}: the truth of the night. ${((performance.now() - began) / 1000).toFixed(1)} s.`);
  }
} catch (error) {
  if (error instanceof UsageError) {
    console.error(`${error.message}\n\n${USAGE}`);
    process.exitCode = 2;
  } else if (error instanceof RangeError) {
    console.error(error.message);
    process.exitCode = 2;
  } else throw error;
}
