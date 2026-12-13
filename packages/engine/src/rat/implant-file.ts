// A rat's implant as a file of data, as a person's device is (`lens/device-file.ts`): what each
// channel records, from where on the skull or in which muscle, through which filters, and where
// each figure was found. Adding an implant is adding a file.
//
// A file is checked as it is read, and refused with every fault it has in one message, since a
// file can come from anyone.

import type { DeviceFact, FactStatus } from '../lens/device-file.ts';
import type { RatChannel, RatImplant } from './implant.ts';
import { RAT_FS } from './signals.ts';

/** The parts of an implant's description that must each be covered by a fact. */
export const RAT_TOPICS = ['places', 'reference', 'muscle', 'electrode', 'rate', 'filters', 'range', 'link'] as const;

const TOP = ['schema', 'id', 'name', 'about', 'link', 'rate', 'screw', 'reference', 'wires', 'channels', 'facts'];
const CHANNEL = ['label', 'kind', 'over', 'ahead', 'side', 'against', 'highPassHz', 'lowPassHz', 'range'];
const STATUSES: readonly FactStatus[] = ['read', 'secondary', 'stand-in', 'not-published'];
/** What each kind of channel can be over. */
const OVER = { eeg: ['frontal', 'parietal'], emg: ['neck'] } as const;
/** How far from bregma a screw can be on a rat's skull, in millimetres: ahead or behind, and to the side. */
const SKULL = { ahead: 8, side: 6 };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isText = (value: unknown, most: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= most;

/** A screw's place from bregma, as a file's header names it. */
const placed = (ahead: number, side: number): string => `AP ${ahead > 0 ? '+' : ''}${ahead} ML ${side} mm`;

/** Makes an implant from a file of data, after checking it. */
export function ratImplantFromFile(data: unknown): RatImplant {
  const faults: string[] = [];
  const fault = (sentence: string): void => void faults.push(sentence);
  if (!isObject(data)) throw new RangeError('An implant file holds one object.');
  const file = data;
  const id = isText(file.id, 32) && /^[a-z0-9][a-z0-9-]*$/.test(file.id) ? file.id : '';
  if (!id) fault('"id" must be up to 32 lower-case letters, digits and hyphens.');
  if (file.schema !== 1) fault('"schema" must be 1.');
  for (const key of Object.keys(file)) if (!TOP.includes(key)) fault(`"${key}" is not a part of an implant file.`);
  if (!isText(file.name, 60)) fault('"name" must be a name of up to 60 characters.');
  if (!isText(file.about, 240)) fault('"about" must say what the implant is, in up to 240 characters.');
  if (file.link !== 'tether' && file.link !== 'radio') fault('"link" must be tether or radio.');
  if (file.rate !== RAT_FS) fault(`"rate" must be ${RAT_FS}: the samples a second the engine makes a rat's signals at.`);
  for (const key of ['screw', 'wires']) if (!isText(file[key], 60)) fault(`"${key}" must say what it is, in up to 60 characters.`);
  const given = Array.isArray(file.channels) ? file.channels : [];
  // A screw is read against the reference unless its channel names another screw to be read against.
  const referenced = given.some((entry: unknown) => isObject(entry) && entry.kind === 'eeg' && entry.against === undefined);
  if ((referenced || file.reference !== undefined) && !isText(file.reference, 60))
    fault('"reference" must say what a screw is read against, in up to 60 characters.');

  /** Checks a screw's place on the skull. */
  const place = (at: string, what: string, where: Record<string, unknown>): void => {
    if (!(isNumber(where.ahead) && Math.abs(where.ahead) <= SKULL.ahead))
      fault(`${at}: "ahead" must be how far ahead of bregma ${what} is, in millimetres, up to ${SKULL.ahead} either way.`);
    if (!(isNumber(where.side) && where.side > 0 && where.side <= SKULL.side))
      fault(`${at}: "side" must be how far to the side of the midline ${what} is, in millimetres, above 0 and up to ${SKULL.side}.`);
  };

  // ---------------------------------------------------------------- the channels

  const channels: RatChannel[] = [];
  if (given.length === 0) fault('"channels" must list at least one channel.');
  given.forEach((entry: unknown, index) => {
    if (!isObject(entry) || !isText(entry.label, 16)) return fault(`Channel ${index + 1} needs a "label" of up to 16 characters.`);
    const at = `Channel ${entry.label}`;
    for (const key of Object.keys(entry)) if (!CHANNEL.includes(key)) fault(`${at}: "${key}" is not a setting of a channel.`);
    const kind = entry.kind;
    if (kind !== 'eeg' && kind !== 'emg') return fault(`${at}: "kind" must be eeg or emg.`);
    const over = OVER[kind] as readonly unknown[];
    if (!over.includes(entry.over)) fault(`${at}: "over" must be ${over.join(' or ')} for an ${kind.toUpperCase()} channel.`);
    let minus: RatChannel['minus'];
    let transducer = String(file.wires);
    if (kind === 'eeg') {
      place(at, 'the screw', entry);
      transducer = `${String(file.screw)} at ${placed(entry.ahead as number, entry.side as number)}`;
      const other = entry.against;
      if (other === undefined) transducer += `; reference ${String(file.reference)}`;
      else if (!(isObject(other) && (OVER.eeg as readonly unknown[]).includes(other.over) && other.over !== entry.over)) {
        fault(
          `${at}: "against" must give the other screw it is read against: "over" ${OVER.eeg.join(' or ')}, not its own, with its "ahead" and "side".`
        );
      } else {
        place(at, 'the screw it is read against', other);
        minus = other.over as RatChannel['minus'];
        transducer += ` against one at ${placed(other.ahead as number, other.side as number)}`;
      }
    } else if (entry.ahead !== undefined || entry.side !== undefined || entry.against !== undefined)
      fault(`${at}: wires in a muscle have no "ahead", "side" or "against".`);
    const [high, low] = [entry.highPassHz, entry.lowPassHz];
    if (!(isNumber(high) && high > 0)) fault(`${at}: "highPassHz" must be a number above 0.`);
    if (!(isNumber(low) && isNumber(high) && low > high && low < RAT_FS / 2))
      fault(`${at}: "lowPassHz" must be above "highPassHz" and under ${RAT_FS / 2}, half the samples a second.`);
    if (!(isNumber(entry.range) && entry.range > 0)) fault(`${at}: "range" must be the microvolts the channel holds either way from zero.`);
    channels.push({
      label: entry.label,
      source: entry.over as RatChannel['source'],
      ...(minus ? { minus } : {}),
      kind,
      transducer,
      highPassHz: high as number,
      lowPassHz: low as number,
      range: entry.range as number
    });
  });
  const seen = new Set<string>();
  for (const channel of channels) {
    if (seen.has(channel.label)) fault(`Two channels share the label "${channel.label}".`);
    seen.add(channel.label);
  }

  // ---------------------------------------------------------------- where the figures come from

  const facts: DeviceFact[] = [];
  const covered = new Set<string>();
  const told = Array.isArray(file.facts) ? file.facts : [];
  if (!Array.isArray(file.facts)) fault('"facts" must list where the figures come from.');
  told.forEach((entry: unknown, index) => {
    const at = `Fact ${index + 1}`;
    if (!isObject(entry)) return fault(`${at} must be an object.`);
    if (!isText(entry.about, 60)) fault(`${at}: "about" must say what it is about, in up to 60 characters.`);
    if (!isText(entry.says, 400)) fault(`${at}: "says" must say what is known, in up to 400 characters.`);
    if (!STATUSES.includes(entry.status as FactStatus)) fault(`${at}: "status" must be one of ${STATUSES.join(', ')}.`);
    const covers = Array.isArray(entry.covers) ? entry.covers : [];
    if (covers.length === 0) fault(`${at}: "covers" must name what it covers.`);
    for (const topic of covers) {
      if ((RAT_TOPICS as readonly unknown[]).includes(topic)) covered.add(topic as string);
      else fault(`${at}: "${String(topic)}" is not a part of a description. The parts are ${RAT_TOPICS.join(', ')}.`);
    }
    const sourced = entry.status === 'read' || entry.status === 'secondary';
    if (sourced && !isText(entry.source, 200))
      fault(`${at}: a figure that was ${entry.status === 'read' ? 'read' : 'found at second hand'} needs a "source".`);
    if (entry.url !== undefined && !(typeof entry.url === 'string' && /^https:\/\//.test(entry.url)))
      fault(`${at}: "url" must begin with https://.`);
    facts.push(entry as unknown as DeviceFact);
  });
  for (const topic of RAT_TOPICS)
    if (!covered.has(topic)) fault(`No fact covers "${topic}": every figure needs its source, or to be called a stand-in.`);

  if (faults.length > 0) {
    throw new RangeError(
      `Implant file${id ? ` "${id}"` : ''} has ${faults.length === 1 ? 'a fault' : `${faults.length} faults`}:\n${faults.map((one) => `  ${one}`).join('\n')}`
    );
  }
  return {
    id,
    name: file.name as string,
    about: file.about as string,
    link: file.link as RatImplant['link'],
    rate: RAT_FS,
    channels,
    facts
  };
}
