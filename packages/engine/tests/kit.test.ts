import { describe, expect, it } from 'vitest';
import {
  KIT_NIGHTS,
  PER_STAGE,
  SHOWN,
  SIMULATED,
  annotationsCsv,
  blindEpochs,
  clockAt,
  epochSvg,
  epochsCsv,
  epochsHtml,
  instructions,
  kitConfig,
  nightsCsv,
  stagesCsv
} from '../src/export/kit.ts';
import { createNight } from '../src/night.ts';
import { STAGE_NAMES } from '../src/score/labels.ts';
import { MODEL_VERSION } from '../src/version.ts';

describe('the scoring kit', () => {
  const nights = KIT_NIGHTS.map((entry) => createNight(kitConfig(entry)));
  const chosen = blindEpochs(nights.map((night) => night.score.labels));

  it('chooses as many epochs of each stage from every night, each scored by a rule that needs no other epoch', () => {
    expect(chosen.length).toBe(PER_STAGE * STAGE_NAMES.length);
    for (const stage of STAGE_NAMES) expect(chosen.filter((one) => one.stage === stage).length, stage).toBe(PER_STAGE);
    for (const one of chosen) {
      const { stages, reasons } = nights[one.night]!.score.labels;
      expect(STAGE_NAMES[stages[one.epoch]!]).toBe(one.stage);
      expect(reasons[one.epoch]).toBe(one.rule);
      // Not one that continues a stage, or follows an arousal: those are scored from the epochs before.
      expect([0, 1, 3, 6, 7, 10, 12, 13]).toContain(one.rule);
      expect(one.epoch).toBeGreaterThanOrEqual(2);
      expect(one.epoch).toBeLessThan(nights[one.night]!.score.labels.stages.length - 2);
    }
    expect(new Set(chosen.map((one) => `${one.night} ${one.epoch}`)).size).toBe(chosen.length);
    expect(new Set(chosen.map((one) => one.night))).toEqual(new Set([0, 1, 2]));
  });

  it('puts them in an order that says nothing, the same every time', () => {
    expect(blindEpochs(nights.map((night) => night.score.labels))).toEqual(chosen);
    const order = chosen.map((one) => STAGE_NAMES.indexOf(one.stage));
    expect(order).not.toEqual([...order].sort((a, b) => a - b));
    const from = chosen.map((one) => one.night);
    expect(from).not.toEqual([...from].sort((a, b) => a - b));
  });

  it('refuses nights that hold too few epochs of a stage to choose from', () => {
    expect(() => blindEpochs([{ stages: [0, 0, 0, 0, 0, 0, 0], reasons: [0, 0, 0, 0, 0, 0, 0] }])).toThrow(RangeError);
  });

  it('gives the answers as tables: every epoch of a night, the blind set, and who slept', () => {
    const stages = stagesCsv(nights[0]!).trim().split('\n');
    expect(stages.length).toBe(961);
    expect(stages[0]).toBe('epoch,start_s,clock,stage,rule');
    expect(stages[1]).toMatch(/^1,0,23:00:00,W,"W: /);
    expect(stages[960]).toMatch(/^960,28770,06:59:30,(W|N1|N2|N3|R),/);
    expect(annotationsCsv(nights[0]!)).toMatch(/^onset_s,duration_s,text\n0,,Lights off\n0,30,Sleep stage W\n/);
    const epochs = epochsCsv(chosen).trim().split('\n');
    expect(epochs.length).toBe(chosen.length + 1);
    expect(epochs[0]).toBe('number,file,epoch,start_s,clock,stage,rule');
    expect(epochs[1]).toMatch(/^1,night-[123],\d+,\d+,\d\d:\d\d:\d\d,(W|N1|N2|N3|R),/);
    expect(nightsCsv()).toBe(
      'file,sleeper,age,sex,condition,severity,seed,model\n' +
        `night-1,Maya,24,female,none,,7,${MODEL_VERSION}\n` +
        `night-2,Leo,52,male,Obstructive sleep apnea,severe,19,${MODEL_VERSION}\n` +
        `night-3,Kai,74,male,Periodic limb movements,moderate,75,${MODEL_VERSION}\n`
    );
    expect(clockAt('23:00', 2 * 3600 + 30)).toBe('01:00:30');
    expect(clockAt('23:00', 0)).toBe('23:00:00');
  });

  it('draws an epoch: its channels, a line each second, a scale bar each, and nothing of its stage', () => {
    const samples = Float32Array.from({ length: 30 * 256 }, (_, at) => ((at % 64) - 32) * 3);
    const svg = epochSvg(
      3,
      40,
      SHOWN.map((label) => ({ label, rate: 256, data: samples, scale: 2, bar: 50 }))
    );
    expect(svg).toMatch(/^<svg /);
    expect(svg).toContain('>Epoch 3 of 40<');
    expect(svg.match(/<polyline /g)!.length).toBe(SHOWN.length);
    expect(svg.match(/<line /g)!.length).toBe(31 + SHOWN.length);
    expect(svg).not.toMatch(/\b(N1|N2|N3|REM|Wake|stage)\b/);
    // Each column of the drawing holds a sample's lowest and highest, and no point is past its row.
    const points = svg.match(/points="([^"]+)"/)![1]!.split(' ');
    expect(points.length).toBeGreaterThan(900);
    const html = epochsHtml([svg, svg]);
    expect(html.match(/<section data-epoch=/g)!.length).toBe(2);
    expect(html.match(/<tr><td>\d+<\/td>/g)!.length).toBe(2);
    expect(html).toContain(SIMULATED);
    expect(html).not.toMatch(/<script/i);
  });

  it('says what is where, and that every signal in it is simulated', () => {
    const text = instructions(['F4-M1', 'Chin'], 'npm run kit -- --out <folder>');
    // The line is wrapped to the page's width: its words are all there, in their order.
    expect(text.replace(/\s+/g, ' ')).toContain(SIMULATED);
    expect(text).toContain('F4-M1, Chin.');
    for (const line of text.split('\n')) expect(line.length, line).toBeLessThanOrEqual(100);
    for (const entry of KIT_NIGHTS) expect(text).toContain(`${entry.file}.edf`);
  });
});
