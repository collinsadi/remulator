// The page of the devices: what each one is, what its channels are, and where every figure in its
// description was found. Written from the device files themselves, so it cannot fall behind them.

import type { RatImplant } from '../rat/implant.ts';
import { bitsFor, type Sensor } from '../sensors/sensor.ts';
import type { Channel, Device } from './device.ts';
import type { FactStatus } from './device-file.ts';

const cell = (text: string): string => text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

const STATUS: Readonly<Record<FactStatus, string>> = {
  read: 'Read',
  secondary: 'At second hand',
  'stand-in': 'Stand-in',
  'not-published': 'Not published'
};
const ELECTRODE: Readonly<Record<Device['electrode'], string>> = {
  'gel-cup': 'cups of gel, glued on',
  hydrogel: 'a patch of solid gel',
  'saline-felt': 'felts wet with salt water',
  'dry-fabric': 'dry fabric',
  'dry-pins': 'dry, soft pins'
};
const KIND: Readonly<Record<Channel['kind'], string>> = {
  head: 'the head',
  muscle: 'a muscle',
  heart: 'the heart',
  airflow: 'air at the nose and mouth',
  'nasal-pressure': 'pressure at the nose',
  effort: 'a belt',
  oximetry: 'oxygen in the blood',
  snore: 'sound at the throat',
  position: 'how the body lies'
};

/** The unit as it is read: the files write "uV" where the page says µV, and "uT" where it says µT. */
const unitOf = (unit: string): string => (unit === 'uV' ? 'µV' : unit === 'uT' ? 'µT' : unit);

const AXIS: Readonly<Record<string, string>> = { x: 'out of the forehead', y: 'toward the left ear', z: 'toward the crown' };
const PLACE: Readonly<Record<string, string>> = {
  'left-outer': 'the left, farther from the lights',
  'left-inner': 'the left, near the lights',
  'right-inner': 'the right, near the lights',
  'right-outer': 'the right, farther from the lights'
};

/** What a sensor reads, in a few words. */
function readsOf(sensor: Sensor): string {
  switch (sensor.kind) {
    case 'acceleration':
      return `acceleration, ${AXIS[sensor.axis!]}`;
    case 'rotation':
      return `turning, about the axis ${AXIS[sensor.axis!]}`;
    case 'magnetic':
      return `the Earth's field, ${AXIS[sensor.axis!]}`;
    case 'optical':
      return sensor.light === 'ambient'
        ? `the room's light alone, at ${PLACE[sensor.place!]}`
        : `${sensor.light} nm light, at ${PLACE[sensor.place!]}`;
    default:
      return 'how full the battery is';
  }
}

function bandOf(channel: Channel): string {
  const { highPassHz: low, lowPassHz: high, notch } = channel;
  const band =
    low !== undefined && high !== undefined
      ? `${low} to ${high} Hz`
      : low !== undefined
        ? `from ${low} Hz`
        : high !== undefined
          ? `up to ${high} Hz`
          : 'as it comes';
  return notch ? `${band}, mains taken out` : band;
}

function listensAt(channel: Channel): string {
  if (channel.kind === 'head') return `${channel.plus} against ${channel.minus}`;
  if (channel.kind === 'muscle')
    return channel.muscle === 'chin' ? 'the chin' : channel.muscle === 'left-leg' ? 'the left leg' : 'the right leg';
  if (channel.kind === 'effort') return channel.belt === 'chest' ? 'a belt round the chest' : 'a belt round the abdomen';
  return KIND[channel.kind];
}

function hardwareOf(device: Device): string[] {
  const lines = [`- Electrodes: ${ELECTRODE[device.electrode]}.`];
  lines.push(
    device.inputImpedanceMohm !== undefined
      ? `- Input impedance: ${device.inputImpedanceMohm} MΩ.`
      : '- Input impedance: not published; a usual value is used.'
  );
  lines.push(
    device.converter
      ? `- Converter: reads its channels one after another, ${device.converter.internalHz} times a second each.`
      : '- Converter: every channel at the same instant.'
  );
  lines.push(
    device.link
      ? `- Link: through the air, ${device.link.packetSamples === 1 ? 'a sample' : `${device.link.packetSamples} samples`} at a time; about ${device.link.burstsPerHour} short losses an hour.`
      : '- Link: none that loses anything.'
  );
  lines.push(device.clockPpm !== undefined ? `- Clock: within ${device.clockPpm} parts in a million.` : '- Clock: the time of the night.');
  lines.push(device.batteryHours !== undefined ? `- Battery: ${device.batteryHours} hours.` : '- Battery: none; it is on mains power.');
  lines.push(`- Cues it can give: ${device.cues.length > 0 ? device.cues.join(', ') : 'none'}.`);
  return lines;
}

/** The page, as Markdown. */
export function devicesPage(devices: readonly Device[], forTools: readonly Device[], implants: readonly RatImplant[] = []): string {
  const lines: string[] = [
    '# The devices',
    '',
    'What each device is, what it records, and where every figure in its description was found. This page is written from',
    'the device files themselves (`packages/engine/src/devices/`) by `npm run devices`, so it cannot fall behind them.',
    '',
    'Each device is laid out as one that is sold, and is named here for what it is, not for the product. A figure marked',
    '"Read" was found in the source named, which was opened. "At second hand" is from a review, a paper that cites it, or',
    'memory of the source, and should be checked before it is relied on. A "Stand-in" has no source: the maker publishes',
    'nothing, and the value is of the usual kind for such a device. "Not published" is left empty in the file.',
    '',
    'A device is a file of data. To add one, write its file; the engine checks it as it is read and says what is wrong',
    'with it. `npm run night -- --device-file <file.json>` records a night with a device that is not in the list.',
    ''
  ];
  const section = (device: Device): void => {
    lines.push(`## ${device.name}`, '', `\`${device.id}\`. ${device.about}`, '');
    if (device.layoutAs) lines.push(`Laid out as the ${device.layoutAs.product}, by ${device.layoutAs.maker}.`, '');
    lines.push('| Channel | Listens at | Samples a second | Band | Range | Step |', '| --- | --- | --- | --- | --- | --- |');
    for (const channel of device.channels) {
      const unit = unitOf(channel.unit);
      const [lowest, highest] = channel.range;
      const range = lowest === -highest ? `±${highest} ${unit}` : `${lowest} to ${highest} ${unit}`;
      const step = channel.step !== undefined ? `${channel.step} ${unit}` : 'too fine to matter';
      lines.push(
        `| ${cell(channel.label)} | ${cell(listensAt(channel))} | ${channel.rate} | ${cell(bandOf(channel))} | ${cell(range.trim())} | ${cell(step)} |`
      );
    }
    if (device.sensors?.length) {
      lines.push(
        '',
        'Its other sensors, written to a file only when asked for, after the channels:',
        '',
        '| Sensor | Reads | Stream | Samples a second | Range | Step |',
        '| --- | --- | --- | --- | --- | --- |'
      );
      for (const sensor of device.sensors) {
        const unit = unitOf(sensor.unit);
        const [lowest, highest] = sensor.range;
        const range = lowest === -highest ? `±${highest} ${unit}` : `${lowest} to ${highest} ${unit}`;
        const step = sensor.step !== undefined ? `${sensor.step} ${unit} (${bitsFor(sensor)} bits)` : 'too fine to matter';
        lines.push(
          `| ${cell(sensor.label)} | ${cell(readsOf(sensor))} | ${sensor.stream} | ${sensor.rate} | ${cell(range.trim())} | ${cell(step.trim())} |`
        );
      }
    }
    lines.push('', ...hardwareOf(device), '');
    lines.push('| What | What is known | Source | How it is known |', '| --- | --- | --- | --- |');
    for (const fact of device.facts) {
      const source = fact.source ? `${fact.source}${fact.url ? ` ([link](${fact.url}))` : ''}` : '';
      lines.push(`| ${cell(fact.about)} | ${cell(fact.says)} | ${cell(source)} | ${STATUS[fact.status]} |`);
    }
    lines.push('');
  };
  devices.forEach(section);
  lines.push(
    '# Devices for the validation tools',
    '',
    'These two record a simulated night as the real nights it is compared with were recorded. No visitor is offered them.',
    ''
  );
  forTools.forEach(section);
  if (implants.length > 0)
    lines.push(
      '# Implants for a rat',
      '',
      'A laboratory rat is recorded through an implant: screws through the skull to the dura, and wires in a muscle. An',
      'implant is a file of data too (`packages/engine/src/rat/implants/`), checked as it is read, and its figures are',
      'marked as a device’s are.',
      ''
    );
  for (const implant of implants) {
    lines.push(`## ${implant.name}`, '', `\`${implant.id}\`. ${implant.about}`, '');
    lines.push('| Channel | Records | Samples a second | Band | Range |', '| --- | --- | --- | --- | --- |');
    for (const channel of implant.channels)
      lines.push(
        `| ${cell(channel.label)} | ${cell(channel.transducer)} | ${implant.rate} | ${channel.highPassHz} to ${channel.lowPassHz} Hz | ±${channel.range} µV |`
      );
    lines.push('', '| What | What is known | Source | How it is known |', '| --- | --- | --- | --- |');
    for (const fact of implant.facts) {
      const source = fact.source ? `${fact.source}${fact.url ? ` ([link](${fact.url}))` : ''}` : '';
      lines.push(`| ${cell(fact.about)} | ${cell(fact.says)} | ${cell(source)} | ${STATUS[fact.status]} |`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
