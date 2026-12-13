import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGUE, DEVICES, PAIRED_BAND, REFERENCE_LAB } from '../src/devices.ts';
import { devicesPage } from '../src/lens/device-page.ts';
import { RAT_IMPLANTS } from '../src/rat/implant.ts';

describe('the page of the devices', () => {
  // The page is written from the device files by `npm run devices`.
  const page = new URL('../../../docs/science/devices.md', import.meta.url);
  // What a formatter may change is left out: the rule under a table's head, and runs of spaces.
  const plain = (text: string): string[] =>
    text
      .split('\n')
      .filter((line) => !/^\|[\s|:-]+\|$/.test(line.trim()))
      .map((line) =>
        line
          .replace(/\s+/g, ' ')
          .replace(/ ?\| ?/g, '|')
          .trim()
      )
      .filter(Boolean);

  it('says what the files say', () => {
    expect(existsSync(page)).toBe(true);
    // If this fails, run `npm run devices`.
    expect(plain(readFileSync(page, 'utf8'))).toEqual(
      plain(devicesPage(CATALOGUE, [REFERENCE_LAB, PAIRED_BAND], Object.values(RAT_IMPLANTS)))
    );
  });

  it('names every device, every channel and every fact', () => {
    const text = devicesPage(CATALOGUE, [REFERENCE_LAB, PAIRED_BAND]);
    for (const device of Object.values(DEVICES)) {
      expect(text).toContain(`## ${device.name}`);
      for (const channel of device.channels) expect(text).toContain(`| ${channel.label} |`);
      for (const fact of device.facts) expect(text).toContain(fact.says);
    }
    expect(text).toContain('Laid out as the');
  });

  it('names each rat’s implant after the devices, with its channels and its facts', () => {
    const implants = Object.values(RAT_IMPLANTS);
    expect(implants.map((implant) => implant.id)).toEqual(['rat-tethered', 'rat-telemetered']);
    const text = devicesPage(CATALOGUE, [REFERENCE_LAB, PAIRED_BAND], implants);
    const after = text.slice(text.indexOf('# Implants for a rat'));
    for (const implant of implants) {
      expect(after).toContain(`## ${implant.name}`);
      for (const channel of implant.channels) expect(after).toContain(`| ${channel.label} | ${channel.transducer} |`);
      for (const fact of implant.facts) expect(after).toContain(fact.says);
    }
    expect(text.indexOf('# Implants for a rat')).toBeGreaterThan(text.indexOf('# Devices for the validation tools'));
  });
});
