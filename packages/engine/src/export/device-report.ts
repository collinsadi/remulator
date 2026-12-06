// What became of a recording on its way from the head to the file: how the device was worn, how
// well each electrode touched the head minute by minute, what its link lost, how far its clock
// ran off, and when its battery ran out. A file holds none of this. It is the truth of the
// device, as the truth of the night is the truth of the sleeper.

import { deviceById } from '../devices.ts';
import type { EngineNight } from '../night.ts';
import type { ContactState, FitState, Lens } from '../types.ts';
import { MODEL_VERSION } from '../version.ts';

export interface DeviceReport {
  model: number;
  device: string;
  fit: FitState;
  /** The channels on the head, each with its two electrodes. */
  channels: { label: string; plus: string; minus: string }[];
  /** How far the device's clock ran fast on this night, in parts in a million. Negative is slow. */
  clockPpm: number;
  /** Seconds the device recorded, by its own clock. */
  recordedSeconds: number;
  /** Hours its battery lasts. Null for a device on mains power. */
  batteryHours: number | null;
  /** Each stretch its link lost: when it began and how long it lasted, in seconds by the device's clock. */
  dropouts: [number, number][];
  contact: {
    /** Seconds between two readings. */
    everySeconds: number;
    /** The input impedance of the amplifier, in megohms. */
    inputMohm: number;
    places: string[];
    /** For each place, its impedance in kilohms at each reading. */
    kohm: number[][];
    /** For each place, the word for its contact at each reading. */
    state: ContactState[][];
  };
}

/** Every this many seconds the contact is read. */
const EVERY = 60;

export function deviceReportOf(night: EngineNight, lens: Lens): DeviceReport {
  const device = deviceById(lens.device);
  const { recording, contact } = night.lensFor({ ...lens, clock: 'device' });
  const whole = Math.floor(night.duration * (1 + recording.clockPpm * 1e-6));
  const recordedSeconds = Math.max(1, Math.min(whole, Math.floor(recording.endsAt)));
  const readings: number[] = [];
  for (let second = 0; second < Math.min(night.duration, recordedSeconds); second += EVERY) readings.push(second);
  return {
    model: MODEL_VERSION,
    device: device.id,
    fit: lens.fit,
    channels: device.channels
      .filter((channel) => channel.kind === 'head')
      .map(({ label, plus, minus }) => ({ label, plus: plus!, minus: minus! })),
    clockPpm: recording.clockPpm,
    recordedSeconds,
    batteryHours: device.batteryHours ?? null,
    dropouts: recording.dropouts({ from: 0, to: recordedSeconds }).map(({ start, duration }) => [start, duration]),
    contact: {
      everySeconds: EVERY,
      inputMohm: contact.inputMohm,
      places: [...contact.places],
      kohm: contact.places.map((_, e) => readings.map((second) => Math.round(contact.kohm(e, second) * 100) / 100)),
      state: contact.places.map((_, e) => readings.map((second) => contact.state(e, second)))
    }
  };
}
