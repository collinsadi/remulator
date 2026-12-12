// A device as the Copilot is told of it: what it records, what it does not, what that leaves it
// unable to tell, and how it is worn.

import type { Channel, Device, FitState } from '@remulator/engine';
import { readingOf } from '../../sheets/dreams.ts';
import { wornAs } from '../../session/setup.ts';

/** What a device records, each with a test of its channels. */
const RECORDS: readonly { what: string; has: (channel: Channel) => boolean }[] = [
  { what: 'the eyes, from electrodes beside them', has: (channel) => channel.kind === 'head' && /^E[12]$/.test(channel.plus ?? '') },
  { what: 'the muscles of the chin', has: (channel) => channel.muscle === 'chin' },
  { what: 'the muscles of the legs', has: (channel) => channel.muscle === 'left-leg' || channel.muscle === 'right-leg' },
  { what: 'the heart', has: (channel) => channel.kind === 'heart' },
  { what: 'air at the nose and mouth', has: (channel) => channel.kind === 'airflow' || channel.kind === 'nasal-pressure' },
  { what: 'breathing, by belts round the chest and abdomen', has: (channel) => channel.kind === 'effort' },
  { what: 'oxygen in the blood', has: (channel) => channel.kind === 'oximetry' },
  { what: 'snoring', has: (channel) => channel.kind === 'snore' },
  { what: 'which way the body lies', has: (channel) => channel.kind === 'position' }
];

/** `fits` is the size of band made for the sleeper's head. */
export function deviceFacts(device: Device, fit: FitState, fits: FitState['size']): Record<string, unknown> {
  const has = (what: string): boolean => device.channels.some(RECORDS.find((one) => one.what === what)!.has);
  const sites = [
    ...new Set(
      device.channels.filter((channel) => channel.kind === 'head' && !/^E[12]$/.test(channel.plus ?? '')).map((channel) => channel.label)
    )
  ];
  const cannot: string[] = [];
  if (readingOf(device).back.length === 0)
    cannot.push('a dream: it has no electrode at the back of the head, where a dream leaves its mark');
  if (!has('air at the nose and mouth') && !has('breathing, by belts round the chest and abdomen'))
    cannot.push('apneas and hypopneas: it records no breathing');
  if (!has('oxygen in the blood')) cannot.push('a fall in oxygen: it records none');
  if (!has('the muscles of the chin')) cannot.push('the slack of the chin’s muscles that the rules use for REM sleep');
  if (!has('the muscles of the legs')) cannot.push('leg movements: it records no leg muscles');
  const worn = device.electrode !== 'gel-cup';
  const as = worn ? wornAs(fit, fits) : null;
  return {
    name: device.name,
    channels: device.channels.length,
    brain_channels: sites,
    also_records: RECORDS.filter((one) => device.channels.some(one.has)).map((one) => one.what),
    cannot_tell: cannot,
    // A laboratory's cups are glued on: nothing about how a band is worn applies to them.
    fit: worn
      ? {
          size: fit.size,
          size_for_this_head: fits,
          height_mm: fit.heightMm,
          tilt_deg: fit.tiltDeg,
          turn_deg: fit.turnDeg,
          tension: fit.tension,
          worn: as ?? 'as set by hand'
        }
      : 'glued on by a technologist'
  };
}
